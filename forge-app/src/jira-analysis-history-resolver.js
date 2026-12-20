import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver';
import { createHistoryStore, isHistoryDemoIssue } from './analysis-history-store';

const history = createHistoryStore(kvs, prefix => WhereConditions.beginsWith(prefix));

export async function analyzeJiraMaintenanceWithHistory(req) {
  // Preserve the existing analysis and its error handling unchanged.
  const analysis = await analyzeJiraMaintenance(req);
  if (!analysis.ok || analysis.source !== 'JIRA_DEMO') return analysis;

  try {
    return { ...analysis, history: await history.save(analysis) };
  } catch {
    // Storage problems must not change the modeled risk or block existing actions.
    console.warn('CutWitness analysis history could not be saved.');
    return {
      ...analysis,
      history: {
        status: 'UNAVAILABLE',
        message: 'Analysis succeeded, but history could not be saved. Run analysis again to retry.'
      }
    };
  }
}

async function canReadDemoIssue(key) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${key}?fields=project,labels`,
    { headers: { Accept: 'application/json' } }
  );
  if (!response.ok) return false;

  const issue = await response.json();
  return issue.key === key &&
    issue.fields?.project?.key === 'CWMAINT' &&
    issue.fields?.labels?.includes('cutwitness-demo') &&
    issue.fields?.labels?.includes('cutwitness-maintenance');
}

export async function checkJiraAnalysisHistoryAccess(req) {
  // Never accept a caller-supplied issue key. Each snapshot contains all three jobs,
  // so verify the current user's access to all three before returning any history.
  const issueKey = req?.context?.extension?.issue?.key;
  if (!isHistoryDemoIssue(issueKey)) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'Open a CWMAINT demo maintenance task.' } };
  }

  try {
    const allowed = await Promise.all(
      ['CWMAINT-1', 'CWMAINT-2', 'CWMAINT-3'].map(canReadDemoIssue)
    );
    if (!allowed.every(Boolean)) {
      return {
        ok: false,
        error: { code: 'FORBIDDEN', message: 'History requires access to all three demo maintenance tasks.' }
      };
    }

    return { ok: true, issueKey };
  } catch {
    console.warn('CutWitness analysis history could not be read.');
    return {
      ok: false,
      error: { code: 'INTEGRATION_ERROR', message: 'Analysis history is unavailable. Please retry.' }
    };
  }
}

export async function getJiraAnalysisHistory(req) {
  const access = await checkJiraAnalysisHistoryAccess(req);
  if (!access.ok) return access;
  try {
    return { ok: true, issueKey: access.issueKey, ...await history.list(access.issueKey) };
  } catch {
    console.warn('CutWitness analysis history could not be read.');
    return {
      ok: false,
      error: { code: 'INTEGRATION_ERROR', message: 'Analysis history is unavailable. Please retry.' }
    };
  }
}
