import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRiskAuditService, summarizeRiskHistory } from '../src/risk-audit-service.js';

const clock = () => new Date('2026-12-20T14:00:00Z');
const id = 'b1c07d27-5555-4444-8888-111111111111';
function setup(pushFails = false) {
  const records = new Map();
  const events = [];
  const kvs = {
    async set(key, value, opts) {
      if (opts?.keyPolicy === 'FAIL_IF_EXISTS' && records.has(key)) throw new Error('exists');
      records.set(key, structuredClone(value));
    },
    async get(key) { return records.get(key); }
  };
  const queue = {
    async push(event) {
      if (pushFails) throw new Error('queue unavailable');
      events.push({ ...event, jobId: 'forge-job-1' });
      return { jobId: 'forge-job-1' };
    }
  };
  const service = createRiskAuditService(kvs, queue, clock, () => id);
  return { service, kvs, queue, records, events };
}

function snapshot(n, status, outages, horizonStart = '2026-12-20T01:00:00+03:00') {
  return {
    analysisFingerprint: String(n).padStart(64, '0'),
    savedAt: '2026-12-20T12:0' + n + ':00Z',
    riskStatus: status, horizonStart,
    scenarios: [{ scenarioId: 'independent', outageMin: outages[0] }, { scenarioId: 'shared-ac', outageMin: outages[1] }],
    recommendation: null,
    evidenceId: status === 'SAFE_IN_MODEL' ? null : 'E-001'
  };
}
const history = () => ({
  issueKey: 'CWMAINT-2', scannedCount: 2, scanIncomplete: false,
  entries: [
    snapshot(2, 'SAFE_IN_MODEL', [0, 0]),
    snapshot(1, 'CONFIRMED_OUTAGE', [15, 60])
  ]
});

test('computes changes across the two most recent saved snapshots', () => {
  const data = history();
  const result = summarizeRiskHistory(data.entries, 2, false);
  assert.equal(result.latest.riskStatus, 'SAFE_IN_MODEL');
  assert.equal(result.previous.riskStatus, 'CONFIRMED_OUTAGE');
  assert.deepEqual(result.scenarios.map(x => x.deltaMin), [-15, -60]);
  assert.deepEqual(result.scenarios.map(x => x.maxOutageMin), [15, 60]);
  assert.equal(result.recordsWithEvidenceQuestions, 1);
});

test('single record and different horizons do not fabricate comparison', () => {
  const data = history();
  assert.equal(summarizeRiskHistory([data.entries[0]], 1, false).scenarios[0].deltaMin, null);
  data.entries[0].horizonStart = '2026-12-21T01:00:00+03:00';
  const summary = summarizeRiskHistory(data.entries, 101, true);
  assert.equal(summary.comparable, false);
  assert.equal(summary.scanIncomplete, true);
  assert.equal(summary.scenarios[1].deltaMin, null);
});

test('queues real event shape, pins inputs, worker persists a terminal result', async () => {
  const { service, events, kvs, queue } = setup();
  const input = history();
  const started = await service.start('CWMAINT-2', input);
  assert.equal(started.status, 'QUEUED');
  assert.equal(started.forgeJobId, 'forge-job-1');
  assert.deepEqual(events[0].body, { issueKey: 'CWMAINT-2', auditId: id });
  assert.equal(events[0].concurrency.limit, 1);
  assert.equal((await service.status('CWMAINT-2', id)).status, 'QUEUED');

  input.entries[0].scenarios[0].outageMin = 999;
  await service.consume(events[0]);
  const restarted = createRiskAuditService(kvs, queue, clock);
  const result = await restarted.status('CWMAINT-2');
  assert.equal(result.status, 'COMPLETED');
  assert.equal(result.summary.scenarios[0].latestMin, 0);
  assert.equal(result.forgeJobId, 'forge-job-1');
  assert.equal(result.auditId, id);
});

test('duplicate event delivery cannot overwrite the first terminal result', async () => {
  const { service, events, kvs, queue, records } = setup();
  await service.start('CWMAINT-2', history());
  await Promise.all([service.consume(events[0]), service.consume(events[0])]);
  const old = await service.status('CWMAINT-2', id);
  const later = createRiskAuditService(kvs, queue, () => new Date('2026-12-21T14:00:00Z'));
  await later.consume(events[0]);
  assert.deepEqual(await later.status('CWMAINT-2', id), old);
  assert.equal([...records.keys()].filter(key => key.endsWith(':outcome')).length, 1);
});

test('rejects invalid scope and no history before queueing', async () => {
  const { service, events } = setup();
  assert.equal((await service.start('PLAT-1', history())).ok, false);
  assert.equal((await service.start('CWMAINT-1', history())).ok, false);
  assert.equal((await service.start('CWMAINT-2', { ...history(), entries: [] })).error.code, 'NO_HISTORY');
  assert.equal(events.length, 0);
  await service.start('CWMAINT-2', history());
  assert.equal((await service.status('CWMAINT-1', id)).error.code, 'NOT_FOUND');
  assert.equal((await service.status('CWMAINT-2', 'invalid')).error.code, 'INVALID_INPUT');
});

test('submission errors remain unconfirmed; no false success result', async () => {
  const { service } = setup(true);
  const started = await service.start('CWMAINT-2', history());
  assert.equal(started.status, 'SUBMISSION_UNCONFIRMED');
  assert.equal((await service.status('CWMAINT-2')).status, 'SUBMISSION_UNCONFIRMED');
});

test('consumer failures retry, then yield a persisted failed status', async () => {
  const { service, events } = setup();
  const data = history();
  data.entries[0].scenarios[0].outageMin = -1;
  await service.start('CWMAINT-2', data);
  await assert.rejects(service.consume(events[0]), /Invalid historical/);
  assert.equal((await service.status('CWMAINT-2')).status, 'QUEUED');
  await service.consume({ ...events[0], retryContext: { retryCount: 3 } });
  assert.equal((await service.status('CWMAINT-2')).status, 'FAILED');
});

test('late delivery after ambiguous submission can still complete', async () => {
  const { service } = setup(true);
  await service.start('CWMAINT-2', history());
  await service.consume({ body: { issueKey: 'CWMAINT-2', auditId: id }, jobId: 'late-job' });
  const result = await service.status('CWMAINT-2');
  assert.equal(result.status, 'COMPLETED');
  assert.equal(result.forgeJobId, 'late-job');
});
