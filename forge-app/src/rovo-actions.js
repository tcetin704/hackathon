import {
  analyzeJiraMaintenanceForIssue
} from './jira-maintenance-resolver';

const ALLOWED_ISSUES = new Set([
  'CWMAINT-1',
  'CWMAINT-2',
  'CWMAINT-3'
]);

const DISCLAIMER =
  'Synthetic topology only. No production network safety guarantee.';

async function runRovoAnalysis(payload) {
  const issueKey =
    typeof payload?.issueKey === 'string'
      ? payload.issueKey.trim().toUpperCase()
      : '';

  if (!ALLOWED_ISSUES.has(issueKey)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message:
          'Provide CWMAINT-1, CWMAINT-2 or CWMAINT-3.'
      }
    };
  }

  const analysis =
    await analyzeJiraMaintenanceForIssue(issueKey);

  if (!analysis.ok) {
    return analysis;
  }

  return analysis;
}

export async function analyzeRisk(payload) {
  const analysis = await runRovoAnalysis(payload);

  if (!analysis.ok) {
    return analysis;
  }

  const result = analysis.result;

  console.info(
    `[ROVO] analyzeRisk: ${analysis.issueKey} - ${result.status}`
  );

  return {
    ok: true,
    source: analysis.source,
    currency: analysis.currency,
    issueKey: analysis.issueKey,
    analyzedAt: new Date().toISOString(),
    analysisFingerprint: analysis.analysisFingerprint,
    horizonStart: analysis.horizonStart,

    status: result.status,

    maintenanceJobs: analysis.jiraJobs.map(job => ({
      jobId: job.id,
      issueKey: job.issueKey,
      startMin: job.startMin,
      durationMin: job.durationMin,
      affectedResourceIds: job.affectedResourceIds
    })),

    scenarioResults: result.scenarioResults,
    recommendedShift: result.shift ?? null,
    scheduleProposal: analysis.scheduleProposal ?? null,
    conflictLinkProposals: analysis.conflictLinkProposals,
    evidenceQuestion: result.question ?? null,
    warnings: result.warnings ?? [],
    disclaimer: DISCLAIMER
  };
}

export async function evaluateEvidence(payload) {
  const analysis = await runRovoAnalysis(payload);

  if (!analysis.ok) {
    return analysis;
  }

  const result = analysis.result;

  console.info(
    `[ROVO] evaluateEvidence: ${analysis.issueKey} - ${result.status}`
  );

  return {
    ok: true,
    source: analysis.source,
    currency: analysis.currency,
    issueKey: analysis.issueKey,
    analyzedAt: new Date().toISOString(),
    analysisFingerprint: analysis.analysisFingerprint,

    status: result.status,

    evidenceQuestion: result.question ?? null,
    verificationCost:
      result.question?.verificationCost ?? null,

    modeledDelayCost:
      result.shift?.delayCost ?? null,

    recommendedShift: result.shift ?? null,
    warnings: result.warnings ?? [],
    disclaimer: DISCLAIMER
  };
}