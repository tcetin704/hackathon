// Immutable, installation-scoped snapshots of successful demo analyses.
const ISSUE_KEYS = ['CWMAINT-1', 'CWMAINT-2', 'CWMAINT-3'];
const PREFIX = 'cw:analysis-history:v1:';

export function isHistoryDemoIssue(issueKey) {
  return ISSUE_KEYS.includes(issueKey);
}

function issuePrefix(issueKey) {
  if (!isHistoryDemoIssue(issueKey)) {
    throw new Error('History is limited to demo maintenance tasks.');
  }
  return PREFIX + issueKey + ':';
}

export function createHistoryStore(kvs, beginsWith, now = () => new Date()) {
  async function save(analysis) {
    if (!analysis?.ok || analysis.source !== 'JIRA_DEMO' ||
        !/^[a-f0-9]{64}$/.test(analysis.analysisFingerprint ?? '')) {
      throw new Error('A successful Jira demo analysis is required.');
    }

    const key = issuePrefix(analysis.issueKey) + analysis.analysisFingerprint;
    const result = analysis.result;
    const snapshot = {
      issueKey: analysis.issueKey,
      analysisFingerprint: analysis.analysisFingerprint,
      savedAt: now().toISOString(),
      horizonStart: analysis.horizonStart,
      currency: analysis.currency ?? null,
      riskStatus: result.status,
      jobs: analysis.jiraJobs.map(job => ({
        jobId: job.id,
        issueKey: job.issueKey,
        startMin: job.startMin,
        durationMin: job.durationMin,
        affectedResourceIds: job.affectedResourceIds,
        maxDelayMin: job.maxDelayMin,
        delayCostPerMin: job.delayCostPerMin ?? null,
        sourceVersion: job.sourceVersion
      })),
      scenarios: result.scenarioResults.map(scenario => ({
        scenarioId: scenario.scenarioId,
        outageMin: scenario.outageMin,
        outages: scenario.outages.map(outage => ({
          startMin: outage.startMin,
          endMin: outage.endMin,
          witnessJobIds: outage.witnessJobIds,
          failedPathIds: outage.failedPathIds
        }))
      })),
      recommendation: result.shift ? {
        jobId: result.shift.jobId,
        delayMin: result.shift.delayMin,
        delayCost: result.shift.delayCost ?? null,
        modelVerified: result.shift.modelVerified === true
      } : null,
      evidenceId: result.question?.evidenceId ?? null
    };

    // Atomic duplicate protection, including concurrent invocations.
    try {
      await kvs.set(key, snapshot, { keyPolicy: 'FAIL_IF_EXISTS' });
      return { status: 'SAVED', savedAt: snapshot.savedAt };
    } catch (error) {
      const existing = await kvs.get(key);
      if (existing?.analysisFingerprint !== snapshot.analysisFingerprint ||
          existing?.issueKey !== snapshot.issueKey) {
        throw error;
      }
      return { status: 'ALREADY_SAVED', savedAt: existing.savedAt };
    }
  }

  async function list(issueKey) {
    const prefix = issuePrefix(issueKey);
    const snapshots = [];
    let cursor;

    // Bound request cost. Keys are fingerprints, not chronological keys.
    for (let page = 0; page < 5; page++) {
      let query = kvs.query().where('key', beginsWith(prefix)).limit(20);
      if (cursor) query = query.cursor(cursor);
      const response = await query.getMany();
      for (const entry of response.results) {
        if (entry.key.startsWith(prefix) && entry.value?.issueKey === issueKey) {
          snapshots.push(entry.value);
        }
      }
      cursor = response.nextCursor;
      if (!cursor) break;
    }

    snapshots.sort((a, b) =>
      b.savedAt.localeCompare(a.savedAt) ||
      a.analysisFingerprint.localeCompare(b.analysisFingerprint)
    );

    return {
      entries: snapshots.slice(0, 10),
      scannedCount: snapshots.length,
      scanIncomplete: Boolean(cursor)
    };
  }

  return { save, list };
}
