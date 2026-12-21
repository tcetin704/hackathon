import {previewPortableDemoSetup,provisionPortableDemoSetup} from './site-demo-setup-resolver.js';
import {getSiteIntegrationMode,legacyDemoOnly} from './site-integration-mode-resolver.js';
import { analyzeAdvancedDemo } from './advanced-resolver';
import Resolver from '@forge/resolver';
import { getJiraTeamworkGraphContext } from './site-config-agent-resolver.js';
import { queueJiraRiskAudit, getJiraRiskAudit } from './jira-risk-audit-resolver';
import api, { route } from '@forge/api';
import { applyJiraMaintenanceShift } from './jira-schedule-update-resolver';
import { verifyJiraMaintenanceAssets } from './jira-assets-resolver';
import { saveJiraMaintenanceAnalysis } from './jira-analysis-comment-resolver';
import { analyzeJiraMaintenanceWithHistory, getJiraAnalysisHistory } from './jira-analysis-history-resolver';
import { publishConfluenceRiskReport } from './confluence-report-resolver.js';
import { getCurrentJiraIssue } from './jira-issue-resolver';
import { runScheduleOptimization } from './scheduler-resolver';
import { runVerificationDecision } from './decision-resolver';
import { runMaintenanceAnalysis } from './analysis-resolver';
import { createEvidenceVerificationRequest } from './jsm-verification-resolver.js';
import { runGraphAnalysis } from './graph-resolver';
import {
  createMaintenanceConflictLink
} from './jira-conflict-links-resolver';
import { analyzeCurrentConfiguredIssue, loadSiteConfigDraft, diagnoseSiteConfigDraft, saveSiteConfigDraft, previewSiteConfigDraft } from './site-config-resolver.js';
import { recordConfiguredAnalysis, getConfiguredAnalysisHistory, queueConfiguredRiskAudit, getConfiguredRiskAudit } from './site-config-history-resolver.js';
import { prepareConfiguredJiraAction, executeConfiguredJiraAction } from './site-config-jira-actions-resolver.js';
const resolver = new Resolver();
resolver.define('previewPortableDemoSetup',previewPortableDemoSetup);
resolver.define('provisionPortableDemoSetup',provisionPortableDemoSetup);
resolver.define('getSiteIntegrationMode', getSiteIntegrationMode);
resolver.define('queueConfiguredRiskAudit', queueConfiguredRiskAudit);
resolver.define('getConfiguredRiskAudit', getConfiguredRiskAudit);
resolver.define('recordConfiguredAnalysis', recordConfiguredAnalysis);
resolver.define('getConfiguredAnalysisHistory', getConfiguredAnalysisHistory);
resolver.define('prepareConfiguredJiraAction', prepareConfiguredJiraAction);
resolver.define('executeConfiguredJiraAction', executeConfiguredJiraAction);
resolver.define('analyzeCurrentConfiguredIssue', analyzeCurrentConfiguredIssue);
resolver.define('loadSiteConfigDraft', loadSiteConfigDraft);
resolver.define('diagnoseSiteConfigDraft', diagnoseSiteConfigDraft);
resolver.define('saveSiteConfigDraft', saveSiteConfigDraft);
resolver.define('previewSiteConfigDraft', previewSiteConfigDraft);

resolver.define('fetchLabels', async (req) => {
  const key = req.context.extension.issue.key;

  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=labels`);

  const data = await res.json();

  const label = data.fields.labels;
  if (label == undefined) {
    console.warn(`${key}: Failed to find labels`);
    return [];
  }

  return label;
});

resolver.define('analyzeMaintenance', runMaintenanceAnalysis);
resolver.define('analyzeGraphMaintenance', runGraphAnalysis);
resolver.define('evaluateVerificationDecision', runVerificationDecision);
resolver.define('optimizeMaintenanceSchedule', runScheduleOptimization);
resolver.define('getCurrentJiraIssue', getCurrentJiraIssue);
resolver.define('analyzeJiraMaintenance', legacyDemoOnly(analyzeJiraMaintenanceWithHistory));
resolver.define('getJiraAnalysisHistory', legacyDemoOnly(getJiraAnalysisHistory));
resolver.define('saveJiraMaintenanceAnalysis', legacyDemoOnly(saveJiraMaintenanceAnalysis));
resolver.define(
  'createEvidenceVerificationRequest',
  legacyDemoOnly(createEvidenceVerificationRequest)
);
resolver.define('applyJiraMaintenanceShift', legacyDemoOnly(applyJiraMaintenanceShift));
resolver.define(
  'createMaintenanceConflictLink',
  legacyDemoOnly(createMaintenanceConflictLink)
);
resolver.define(
  'publishConfluenceRiskReport',
  legacyDemoOnly(publishConfluenceRiskReport)
);
resolver.define(
  'verifyJiraMaintenanceAssets',
  legacyDemoOnly(verifyJiraMaintenanceAssets)
);
resolver.define('queueJiraRiskAudit', legacyDemoOnly(queueJiraRiskAudit));
resolver.define('getJiraRiskAudit', legacyDemoOnly(getJiraRiskAudit));
resolver.define('getJiraTeamworkGraphContext', getJiraTeamworkGraphContext);
resolver.define('analyzeAdvancedDemo', analyzeAdvancedDemo);
export const handler = resolver.getDefinitions();




