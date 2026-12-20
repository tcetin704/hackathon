import { randomUUID } from 'node:crypto';
import { isHistoryDemoIssue } from './analysis-history-store.js';

const NAMESPACE = 'cw:risk-audit:v1:';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const MAX_RETRIES = 3;
const UNCONFIRMED_AFTER_MS = 96 * 60 * 60 * 1000;

function base(issueKey) {
  if (!isHistoryDemoIssue(issueKey)) throw new Error('Invalid demo issue.');
  return NAMESPACE + issueKey + ':';
}

function jobKey(issueKey, auditId, part) {
  if (!UUID.test(auditId ?? '')) throw new Error('Invalid audit ID.');
  return base(issueKey) + auditId + ':' + part;
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

// Compare historical model results, not actual network measurements.
export function summarizeRiskHistory(records, scannedCount, scanIncomplete) {
  if (!records.length) throw new Error('No saved analyses.');
  const ordered = [...records].sort((a, b) =>
    b.savedAt.localeCompare(a.savedAt) ||
    a.analysisFingerprint.localeCompare(b.analysisFingerprint)
  );
  const [latest, previous] = ordered;
  const comparable = Boolean(previous && latest.horizonStart === previous.horizonStart);
  const statuses = new Map();
  const scenarioStats = new Map();

  for (const record of ordered) {
    statuses.set(record.riskStatus, (statuses.get(record.riskStatus) ?? 0) + 1);
    for (const scenario of record.scenarios) {
      if (!Number.isFinite(scenario.outageMin) || scenario.outageMin < 0) {
        throw new Error('Invalid historical outage duration.');
      }
      const stats = scenarioStats.get(scenario.scenarioId) ?? {
        scenarioId: scenario.scenarioId, maxOutageMin: 0, observedRecords: 0
      };
      stats.maxOutageMin = Math.max(stats.maxOutageMin, scenario.outageMin);
      stats.observedRecords++;
      scenarioStats.set(scenario.scenarioId, stats);
    }
  }

  const scenarios = [...scenarioStats.values()].map(stats => {
    const latestMin = latest.scenarios.find(item => item.scenarioId === stats.scenarioId)?.outageMin ?? null;
    const previousMin = comparable
      ? previous.scenarios.find(item => item.scenarioId === stats.scenarioId)?.outageMin ?? null
      : null;
    return {
      ...stats, latestMin, previousMin,
      deltaMin: latestMin !== null && previousMin !== null ? latestMin - previousMin : null
    };
  });

  return {
    recordCount: ordered.length,
    scannedCount,
    scanIncomplete,
    latest: {
      fingerprint: latest.analysisFingerprint,
      savedAt: latest.savedAt,
      riskStatus: latest.riskStatus,
      horizonStart: latest.horizonStart,
      recommendation: latest.recommendation ?? null,
      evidenceId: latest.evidenceId ?? null
    },
    previous: previous ? {
      fingerprint: previous.analysisFingerprint,
      savedAt: previous.savedAt,
      riskStatus: previous.riskStatus,
      horizonStart: previous.horizonStart
    } : null,
    comparable,
    riskCounts: [...statuses].map(([riskStatus, count]) => ({ riskStatus, count })),
    scenarios,
    recordsWithEvidenceQuestions: ordered.filter(record => record.evidenceId).length
  };
}

export function createRiskAuditService(kvs, queue, now = () => new Date(), makeId = randomUUID) {
  async function start(issueKey, history) {
    if (!isHistoryDemoIssue(issueKey) || history.issueKey !== issueKey) {
      return fail('INVALID_INPUT', 'Open the matching demo maintenance task.');
    }
    if (!history.entries.length) return fail('NO_HISTORY', 'Run a Jira maintenance analysis before queuing an audit.');

    // Pin the exact bounded history view at submission time. Later analyses do not
    // change the inputs to an already queued audit.
    const auditId = makeId();
    const request = {
      auditId, issueKey, createdAt: now().toISOString(),
      scannedCount: history.scannedCount,
      scanIncomplete: history.scanIncomplete,
      records: history.entries.slice(0, 10).map(entry => ({
        analysisFingerprint: entry.analysisFingerprint,
        savedAt: entry.savedAt,
        riskStatus: entry.riskStatus,
        horizonStart: entry.horizonStart,
        scenarios: entry.scenarios.map(({ scenarioId, outageMin }) => ({ scenarioId, outageMin })),
        recommendation: entry.recommendation ?? null,
        evidenceId: entry.evidenceId ?? null
      }))
    };

    await kvs.set(jobKey(issueKey, auditId, 'request'), request, { keyPolicy: 'FAIL_IF_EXISTS' });
    await kvs.set(base(issueKey) + 'latest', { auditId });

    let forgeJobId;
    try {
      ({ jobId: forgeJobId } = await queue.push({
        body: { issueKey, auditId },
        concurrency: { key: 'cw-risk-audit-' + issueKey, limit: 1 }
      }));
      if (typeof forgeJobId !== 'string' || !forgeJobId) throw new Error('Missing Forge job ID.');
    } catch {
      // A lost response is not proof of rejection. A delivered worker can still
      // complete this request; its outcome takes precedence over this marker.
      await kvs.set(jobKey(issueKey, auditId, 'submission'), { status: 'SUBMISSION_UNCONFIRMED' });
      return { ok: true, issueKey, auditId, status: 'SUBMISSION_UNCONFIRMED' };
    }

    try {
      await kvs.set(jobKey(issueKey, auditId, 'submission'), { status: 'QUEUED', forgeJobId });
    } catch {
      // The event was accepted. Its consumer can persist the outcome independently.
      console.warn('CutWitness audit queue metadata could not be saved.');
    }
    return { ok: true, issueKey, auditId, status: 'QUEUED', forgeJobId, createdAt: request.createdAt };
  }

  async function status(issueKey, auditId) {
    if (!isHistoryDemoIssue(issueKey)) return fail('INVALID_INPUT', 'Open a demo maintenance task.');
    if (auditId == null) {
      auditId = (await kvs.get(base(issueKey) + 'latest'))?.auditId;
      if (!auditId) return { ok: true, issueKey, status: 'NO_AUDIT' };
    }
    if (!UUID.test(auditId)) return fail('INVALID_INPUT', 'Invalid audit ID.');

    const request = await kvs.get(jobKey(issueKey, auditId, 'request'));
    if (!request || request.issueKey !== issueKey || request.auditId !== auditId) {
      return fail('NOT_FOUND', 'Audit not found for this maintenance task.');
    }
    const result = await kvs.get(jobKey(issueKey, auditId, 'outcome'));
    const submission = await kvs.get(jobKey(issueKey, auditId, 'submission'));
    let pendingStatus = submission?.status ?? 'SUBMISSION_PENDING';
    if (now().getTime() - Date.parse(request.createdAt) > UNCONFIRMED_AFTER_MS) {
      pendingStatus = 'UNCONFIRMED';
    }
    return {
      ok: true, issueKey, auditId, createdAt: request.createdAt,
      forgeJobId: submission?.forgeJobId ?? null,
      status: pendingStatus,
      ...(result ?? {})
    };
  }

  async function finish(request, result) {
    const key = jobKey(request.issueKey, request.auditId, 'outcome');
    try {
      await kvs.set(key, result, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (error) {
      const existing = await kvs.get(key);
      if (existing?.auditId !== request.auditId || existing?.issueKey !== request.issueKey) throw error;
      // Event delivery is at-least-once. Never overwrite the first terminal result.
    }
  }

  async function consume(event) {
    const { issueKey, auditId } = event?.body ?? {};
    if (!isHistoryDemoIssue(issueKey) || !UUID.test(auditId ?? '')) {
      console.warn('Ignoring malformed CutWitness audit event.');
      return;
    }

    const request = await kvs.get(jobKey(issueKey, auditId, 'request'));
    if (!request || request.issueKey !== issueKey || request.auditId !== auditId) {
      throw new Error('CutWitness audit request unavailable.');
    }
    if (await kvs.get(jobKey(issueKey, auditId, 'outcome'))) return;

    const common = {
      issueKey, auditId, forgeJobId: event.jobId ?? null,
      completedAt: now().toISOString()
    };

    try {
      const summary = summarizeRiskHistory(request.records, request.scannedCount, request.scanIncomplete);
      await finish(request, { ...common, status: 'COMPLETED', summary });
    } catch (error) {
      // Throw transient failures to allow Forge to retry delivery. After a
      // bounded number of retries, try to persist a terminal failure.
      if ((event.retryContext?.retryCount ?? 0) < MAX_RETRIES) throw error;
      await finish(request, {
        ...common, status: 'FAILED',
        message: 'Background audit failed after retries. Start a new audit to try again.'
      });
    }
  }

  return { start, status, consume };
}
