import api, { route } from '@forge/api';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver';

function failure(code, message) {
  return {
    ok: false,
    error: { code, message }
  };
}

export async function saveJiraMaintenanceAnalysis(req) {
  const fingerprint = req?.payload?.analysisFingerprint;

  if (
    req?.payload?.confirmed !== true ||
    typeof fingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(fingerprint)
  ) {
    return failure(
      'INVALID_INPUT',
      'Analysis confirmation is required.'
    );
  }

  const latest = await analyzeJiraMaintenance(req);

  if (!latest.ok) {
    return latest;
  }

  if (latest.analysisFingerprint !== fingerprint) {
    return failure(
      'STALE_INPUT',
      'Maintenance data has changed. Run the analysis again.'
    );
  }

  const result = latest.result;

  const lines = [
    'CutWitness + RouteGuard — Maintenance Risk Report',
    'Synthetic network topology — demonstration only.',
    `Analysis time: ${new Date().toISOString()}`,
    `Risk status: ${result.status}`,
    `Horizon start: ${latest.horizonStart}`,
    'Maintenance records:'
  ];

  for (const job of latest.jiraJobs) {
    lines.push(
      `${job.issueKey} / ${job.id}: ` +
      `start ${job.startMin} min, ` +
      `duration ${job.durationMin} min, ` +
      `resources ${job.affectedResourceIds.join(', ')}`
    );
  }

  for (const scenario of result.scenarioResults) {
    lines.push(
      `Scenario ${scenario.scenarioId}: ` +
      `${scenario.outageMin} min modeled outage.`
    );

    for (const outage of scenario.outages) {
      lines.push(
        `Minute ${outage.startMin}–${outage.endMin}. ` +
        `Minimum witness: ${outage.witnessJobIds.join(', ')}. ` +
        `Failed paths: ${outage.failedPathIds.join(', ')}.`
      );
    }
  }

  if (result.shift) {
    lines.push(
      `Recommendation: delay ${result.shift.jobId} ` +
      `by ${result.shift.delayMin} minutes.`,
      `Modeled delay cost: ${result.shift.delayCost ?? 'Unknown'} TRY.`,
      `Model verified: ${result.shift.modelVerified ? 'Yes' : 'No'}.`
    );
  }

  if (result.question) {
    lines.push(
      `Evidence ${result.question.evidenceId}: ` +
      result.question.question
    );
  }

  lines.push(...result.warnings);

  lines.push(
    `Analysis fingerprint: ${fingerprint}`,
    'This report does not approve maintenance or guarantee live network safety.'
  );

  const body = {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: line
        }
      ]
    }))
  };

  try {
    const res = await api.asUser().requestJira(
      route`/rest/api/3/issue/${latest.issueKey}/comment`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ body })
      }
    );

    if (res.status !== 201) {
      return failure(
        'JIRA_WRITE_FAILED',
        `Could not save analysis (${res.status}).`
      );
    }

    const comment = await res.json().catch(() => null);

    return {
      ok: true,
      issueKey: latest.issueKey,
      commentId: comment?.id ?? null
    };
  } catch {
    return failure(
      'INTEGRATION_ERROR',
      'Save outcome unavailable. Check Jira comments before retrying.'
    );
  }
}