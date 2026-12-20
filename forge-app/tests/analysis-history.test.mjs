import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryStore, isHistoryDemoIssue } from '../src/analysis-history-store.js';

function fakeKvs() {
  const values = new Map();
  let failWrite = false;
  return {
    values,
    set failWrite(value) { failWrite = value; },
    async set(key, value, options) {
      assert.equal(options.keyPolicy, 'FAIL_IF_EXISTS');
      if (failWrite || values.has(key)) throw new Error('write failed');
      values.set(key, structuredClone(value));
    },
    async get(key) { return values.get(key); },
    query() {
      let prefix, size, offset = 0;
      return {
        where(field, condition) { assert.equal(field, 'key'); prefix = condition; return this; },
        limit(value) { size = value; return this; },
        cursor(value) { offset = Number(value); return this; },
        async getMany() {
          const entries = [...values.entries()].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
          return {
            results: entries.slice(offset, offset + size).map(([key, value]) => ({key, value})),
            nextCursor: offset + size < entries.length ? String(offset + size) : undefined
          };
        }
      };
    }
  };
}

const fixture = (issueKey = 'CWMAINT-1', fingerprint = 'a'.repeat(64)) => ({
  ok: true, source: 'JIRA_DEMO', issueKey, analysisFingerprint: fingerprint,
  horizonStart: '2026-12-20T01:00:00+03:00',
  jiraJobs: [{id: 'J101', issueKey: 'CWMAINT-1', startMin: 0, durationMin: 60,
    affectedResourceIds: ['R-A'], maxDelayMin: 90, sourceVersion: '2026-12-19T22:00:00Z'}],
  result: {
    status: 'CONFIRMED_OUTAGE',
    scenarioResults: [{scenarioId: 'independent', outageMin: 15, outages: [
      {startMin: 45, endMin: 60, witnessJobIds: ['J101'], failedPathIds: ['A']}
    ]}],
    shift: {jobId: 'J102', delayMin: 75, delayCost: 750, modelVerified: true},
    question: {evidenceId: 'E-001'}
  }
});
const makeStore = (kvs, now) => createHistoryStore(kvs, prefix => prefix, now);

test('saves a complete snapshot and reads it after a new store instance', async () => {
  const kvs = fakeKvs();
  const input = fixture();
  const result = await makeStore(kvs).save(input);
  assert.equal(result.status, 'SAVED');
  const { entries } = await makeStore(kvs).list(input.issueKey);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].riskStatus, 'CONFIRMED_OUTAGE');
  assert.equal(entries[0].scenarios[0].outages[0].endMin, 60);
  assert.equal(entries[0].recommendation.delayCost, 750);
  assert.equal(entries[0].jobs[0].delayCostPerMin, null);
  assert.equal(entries[0].evidenceId, 'E-001');
});

test('concurrent identical saves preserve one immutable record', async () => {
  const kvs = fakeKvs();
  const store = makeStore(kvs);
  const results = await Promise.all([store.save(fixture()), store.save(fixture())]);
  assert.deepEqual(results.map(item => item.status).sort(), ['ALREADY_SAVED', 'SAVED']);
  assert.equal(results[0].savedAt, results[1].savedAt);
  assert.equal(kvs.values.size, 1);
});

test('changed fingerprints create separate snapshots, other issues remain isolated', async () => {
  const kvs = fakeKvs();
  const store = makeStore(kvs);
  await store.save(fixture());
  const safe = fixture('CWMAINT-1', 'b'.repeat(64));
  safe.result = {status: 'SAFE_IN_MODEL', scenarioResults: [{scenarioId: 'independent', outageMin: 0, outages: []}]};
  await store.save(safe);
  await store.save(fixture('CWMAINT-2'));
  const { entries } = await store.list('CWMAINT-1');
  assert.equal(entries.length, 2);
  assert.ok(entries.some(item => item.riskStatus === 'SAFE_IN_MODEL' && item.recommendation === null));
  assert.equal((await store.list('CWMAINT-2')).entries.length, 1);
});

test('rejects non-demo issues, failed analyses and invalid fingerprints', async () => {
  const store = makeStore(fakeKvs());
  assert.equal(isHistoryDemoIssue('PLAT-1'), false);
  await assert.rejects(store.save(fixture('PLAT-1')));
  await assert.rejects(store.save({...fixture(), ok: false}));
  await assert.rejects(store.save(fixture('CWMAINT-1', 'bad-key')));
  await assert.rejects(store.list('PLAT-1'));
});

test('write failure without an existing matching record is not a success', async () => {
  const kvs = fakeKvs();
  kvs.failWrite = true;
  await assert.rejects(makeStore(kvs).save(fixture()), /write failed/);
  assert.equal(kvs.values.size, 0);
});

test('list follows cursors, sorts by date and discloses the scan cap', async () => {
  const kvs = fakeKvs();
  let time = 0;
  const store = makeStore(kvs, () => new Date(1760000000000 + 1000 * time++));
  for (let i = 0; i < 101; i++) {
    await store.save(fixture('CWMAINT-1', i.toString(16).padStart(64, '0')));
  }
  const data = await store.list('CWMAINT-1');
  assert.equal(data.scannedCount, 100);
  assert.equal(data.scanIncomplete, true);
  assert.equal(data.entries.length, 10);
  assert.equal(data.entries[0].analysisFingerprint, (99).toString(16).padStart(64, '0'));
});
