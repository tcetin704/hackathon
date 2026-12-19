import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeMaintenance, validateInput, AnalysisError } from '../index.ts';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const demo = readJson('../../shared/fixtures/demo-input.json');
const expected = readJson('../../shared/fixtures/demo-expected-response.json').result;
const fresh = () => structuredClone(demo);
const independent = () => {
  const x = fresh(); x.scenarios = x.scenarios.filter(s => s.id === 'independent'); return x;
};
const shared = () => {
  const x = fresh(); x.scenarios = x.scenarios.filter(s => s.id === 'shared-ac'); return x;
};

test('shared v1 fixture: exact reference result and JSON serialization', () => {
  const input = fresh();
  const before = JSON.stringify(input);
  const actual = analyzeMaintenance(input);
  assert.deepEqual(actual, expected);
  assert.equal(JSON.stringify(input), before, 'engine must not mutate input');
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), actual);
});

test('independent routes: all three cause exactly 15 minutes of outage', () => {
  const r = analyzeMaintenance(independent());
  assert.equal(r.status, 'CONFIRMED_OUTAGE');
  assert.equal(r.scenarioResults[0].outageMin, 15);
  assert.deepEqual(r.scenarioResults[0].outages[0].witnessJobIds, ['J101','J102','J103']);
  assert.equal(r.shift.jobId, 'J103');
  assert.equal(r.shift.delayMin, 15);
  assert.equal(r.shift.delayCost, 150);
  assert.equal(r.question, null);
});

test('any two independent maintenance jobs keep a route available', () => {
  for (let remove = 0; remove < 3; remove++) {
    const x = independent(); x.jobs.splice(remove, 1);
    const r = analyzeMaintenance(x);
    assert.equal(r.status, 'SAFE_IN_MODEL');
    assert.equal(r.scenarioResults[0].outageMin, 0);
    assert.equal(r.shift, null);
  }
});

test('shared physical segments expose a hidden two-job minimum witness', () => {
  const r = analyzeMaintenance(shared());
  assert.equal(r.scenarioResults[0].outageMin, 60);
  assert.deepEqual(r.scenarioResults[0].outages.map(o => o.witnessJobIds), [
    ['J101','J102'], ['J101','J102'], ['J102','J103'],
  ]);
  assert.equal(r.shift.jobId, 'J102');
  assert.equal(r.shift.delayMin, 75);
});

test('two jobs: one of two modeled worlds has a potential outage', () => {
  const x = fresh(); x.jobs.pop();
  const r = analyzeMaintenance(x);
  assert.equal(r.status, 'POTENTIAL_OUTAGE');
  assert.deepEqual(r.scenarioResults.map(s => s.outageMin), [0,30]);
  assert.equal(r.question.evidenceId, 'E-001');
});

test('half-open intervals: end at 60 then start at 60 is not overlap', () => {
  const x = independent(); x.jobs[2].startMin = 60;
  const r = analyzeMaintenance(x);
  assert.equal(r.status, 'SAFE_IN_MODEL');
  assert.equal(r.scenarioResults[0].outageMin, 0);
});

test('incomplete topology can never be declared safe', () => {
  const x = independent(); x.coverageComplete = false; x.jobs.pop();
  const r = analyzeMaintenance(x);
  assert.equal(r.status, 'INSUFFICIENT_EVIDENCE');
  assert.match(r.warnings[1], /incomplete/);
});

test('incomplete topology with known outage warns without asserting certainty', () => {
  const x = fresh(); x.coverageComplete = false;
  const r = analyzeMaintenance(x);
  assert.equal(r.status, 'POTENTIAL_OUTAGE');
  assert.equal(r.shift.modelVerified, false);
});

test('missing model entirely remains insufficient evidence, not a safe result', () => {
  const x = fresh(); x.coverageComplete = false; x.scenarios = [];
  const r = analyzeMaintenance(x);
  assert.equal(r.status, 'INSUFFICIENT_EVIDENCE');
  assert.equal(r.shift, null);
  assert.deepEqual(r.scenarioResults, []);
});

test('confirmed evidence narrows scenario set and reduces required shift', () => {
  const x = independent();
  x.evidence[0].status = 'VERIFIED';
  x.evidence[0].observedAt = '2026-12-19T12:00:00Z';
  const r = analyzeMaintenance(x);
  assert.equal(r.shift.delayMin, 15);
  assert.equal(r.question, null);
});

test('old VERIFIED timestamp is treated as unresolved rather than trusting its label', () => {
  const x = fresh(); x.evidence[0].status = 'VERIFIED';
  const r = analyzeMaintenance(x);
  assert.equal(r.question.evidenceId, 'E-001');
  assert.ok(r.warnings.some(w => w.includes('is stale')));
});

test('verification costs absent are null, never fabricated', () => {
  const x = fresh();
  delete x.jobs[1].delayCostPerMin;
  delete x.evidence[0].verificationCost;
  const r = analyzeMaintenance(x);
  assert.equal(r.shift.delayCost, null);
  assert.equal(r.question.verificationCost, null);
  assert.equal(r.question.alternativeDelayCost, null);
});

test('no feasible shift when permitted windows forbid postponement', () => {
  const x = fresh(); x.jobs.forEach(j => j.maxDelayMin = 0);
  const r = analyzeMaintenance(x);
  assert.equal(r.shift, null);
  assert.ok(r.warnings.some(w => w.includes('No feasible')));
});

test('deterministic tie break does not depend on incoming job or path order', () => {
  const input = fresh(); input.jobs.reverse();
  input.scenarios.forEach(s => s.paths.reverse());
  assert.deepEqual(analyzeMaintenance(input), expected);
});

test('invalid input and structural limits return typed errors', () => {
  const cases = [
    [null, 'INVALID_INPUT'],
    [{...fresh(), contractVersion: '2'}, 'INVALID_INPUT'],
    [{...fresh(), horizonMin: 0}, 'INVALID_INPUT'],
    [{...fresh(), horizonMin: 1441}, 'LIMIT_EXCEEDED'],
    [{...fresh(), horizonStart: '2026-02-30T01:00:00+03:00'}, 'INVALID_INPUT'],
    [{...fresh(), horizonStart: '2026-12-20T01:00:00'}, 'INVALID_INPUT'],
    [{...fresh(), scenarios: []}, 'INVALID_INPUT'],
    [{...fresh(), jobs: [{...fresh().jobs[0], durationMin: 0}]}, 'INVALID_INPUT'],
    [{...fresh(), jobs: [{...fresh().jobs[0], startMin: 220}]}, 'INVALID_INPUT'],
    [{...fresh(), jobs: Array.from({length: 25}, (_, i) => ({...fresh().jobs[0], id: 'J'+i}))}, 'LIMIT_EXCEEDED'],
    [{...fresh(), jobs: Array.from({length: 9}, (_, i) => ({...fresh().jobs[0], id: 'J'+i}))}, 'LIMIT_EXCEEDED'],
    [{...fresh(), jobs: [fresh().jobs[0], fresh().jobs[0]]}, 'INVALID_INPUT'],
    [{...fresh(), evidence: [{...fresh().evidence[0], status: ['VERIFIED']}]}, 'INVALID_INPUT'],
    [{...fresh(), evidence: [{...fresh().evidence[0], verificationCost: -1}]}, 'INVALID_INPUT'],
    [{...fresh(), evidence: [{...fresh().evidence[0], answerScenarioIds:{yes:['independent'],no:['independent']}}]}, 'INVALID_INPUT'],
  ];
  for (const [value, code] of cases) {
    assert.throws(() => validateInput(value), e => e instanceof AnalysisError && e.code === code);
  }
});

test('more than 32 paths remain representable by internal BigInt mask', () => {
  const x = independent();
  x.scenarios[0].paths = Array.from({length: 40}, (_, i) => ({
    id: 'P' + String(i).padStart(2,'0'), name: 'Path '+i, resourceIds: ['R-A'],
  }));
  x.jobs = [x.jobs[0]];
  const r = analyzeMaintenance(x);
  assert.equal(r.scenarioResults[0].outages[0].failedPathIds.length, 40);
  assert.deepEqual(r.scenarioResults[0].outages[0].witnessJobIds, ['J101']);
});

test('minimum witness matches brute force cardinality and sorted tie-break', () => {
  const x = independent();
  x.jobs = [
    {...x.jobs[0], id: 'J01', affectedResourceIds: ['R-A','R-B'], startMin: 0},
    {...x.jobs[1], id: 'J02', affectedResourceIds: ['R-B','R-C'], startMin: 0},
    {...x.jobs[2], id: 'J03', affectedResourceIds: ['R-A','R-C'], startMin: 0},
  ];
  assert.deepEqual(analyzeMaintenance(x).scenarioResults[0].outages[0].witnessJobIds, ['J01','J02']);
});

test('minute-by-minute independent oracle: random plans and optimal single delay', () => {
  let seed = 29317;
  const random = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n);
  function minutes(jobs, scenario, horizon) {
    let out = 0;
    for (let t = 0; t < horizon; t++) {
      const targets = new Set(jobs.filter(j => j.startMin <= t && t < j.startMin + j.durationMin)
        .flatMap(j => j.affectedResourceIds));
      if (scenario.paths.every(p => p.resourceIds.some(r => targets.has(r)))) out++;
    }
    return out;
  }
  for (let iteration = 0; iteration < 160; iteration++) {
    const x = fresh();
    x.horizonMin = 12; x.stepMin = 1;
    for (const j of x.jobs) {
      j.startMin = random(8); j.durationMin = 1 + random(4); j.maxDelayMin = random(6);
    }
    const r = analyzeMaintenance(x);
    const oracle = x.scenarios.map(s => minutes(x.jobs, s, x.horizonMin));
    assert.deepEqual(r.scenarioResults.map(s => s.outageMin), oracle);
    let optimal = null;
    if (oracle.some(n => n > 0)) {
      for (let delay = 1; delay <= 5 && !optimal; delay++) {
        for (const job of x.jobs) {
          if (delay > job.maxDelayMin || job.startMin + job.durationMin + delay > x.horizonMin) continue;
          const shifted = x.jobs.map(j => ({...j, startMin: j.startMin+(j.id===job.id?delay:0)}));
          if (x.scenarios.every(s => minutes(shifted,s,x.horizonMin) === 0)) {
            optimal = {jobId: job.id, delayMin: delay}; break;
          }
        }
      }
    }
    assert.deepEqual(r.shift && {jobId:r.shift.jobId, delayMin:r.shift.delayMin}, optimal);
  }
});
