import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateVerificationDecision } from '../decision.ts';
import { analyzeMaintenance } from '../index.ts';
import { buildGraphAnalysisInput } from '../graph.ts';

const demo = JSON.parse(readFileSync(new URL('../../shared/fixtures/demo-input.json', import.meta.url),'utf8'));
const graph = JSON.parse(readFileSync(new URL('../fixtures/graph-demo-input.json', import.meta.url),'utf8'));
const fresh = () => structuredClone(demo);
const evaluate = input => evaluateVerificationDecision(input,analyzeMaintenance);

test('exact conditional cost comparison and sensitivity threshold',()=>{
  const report=evaluate(fresh());
  assert.equal(report.question.evidenceId,'E-001');
  assert.equal(report.immediatePlan.delayCost,750);
  assert.deepEqual(report.outcomes.map(o=>({
    answer:o.answer, delay:o.plan.shift.delayMin, job:o.plan.shift.jobId, total:o.totalCost,
    savings:o.savingsVsImmediate
  })),[
    {answer:'yes',delay:75,job:'J102',total:1000,savings:-250},
    {answer:'no',delay:15,job:'J103',total:400,savings:350},
  ]);
  assert.equal(report.costComparison.relation,'CHEAPER_IN_SOME_WITH_EXTRA_COST');
  assert.equal(report.costComparison.minVerificationThenDelayCost,400);
  assert.equal(report.costComparison.maxVerificationThenDelayCost,1000);
  assert.equal(report.costComparison.bestCaseSavings,350);
  assert.equal(report.costComparison.worstCaseSavings,-250);
  assert.equal(report.costComparison.breakEven.lowerCostAnswer,'no');
  assert.ok(Math.abs(report.costComparison.breakEven.requiredProbability - 5/12) < 1e-12);
  assert.match(report.costComparison.breakEven.assumption,/not a probability estimate/);
});

test('graph-derived worlds produce the same decision economics',()=>{
  const r=evaluate(buildGraphAnalysisInput(graph));
  assert.equal(r.costComparison.immediateDelayCost,750);
  assert.deepEqual(r.outcomes.map(o=>o.totalCost),[1000,400]);
});

test('hypothetical filtering never mutates the input or invents a verification',()=>{
  const x=fresh(),before=JSON.stringify(x);
  const r=evaluate(x);
  assert.equal(JSON.stringify(x),before);
  assert.equal(x.evidence[0].status,'STALE');
  assert.equal(r.question.evidenceId,'E-001');
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
});

test('zero verification cost can save money without increasing modeled delay expense',()=>{
  const x=fresh();x.evidence[0].verificationCost=0;
  const r=evaluate(x);
  assert.equal(r.costComparison.relation,'CHEAPER_IN_SOME_WITHOUT_EXTRA_COST');
  assert.deepEqual(r.outcomes.map(o=>o.totalCost),[750,150]);
  assert.equal(r.costComparison.breakEven,null);
});

test('high verification cost means no modeled answer is cheaper',()=>{
  const x=fresh();x.evidence[0].verificationCost=700;
  const r=evaluate(x);
  assert.equal(r.costComparison.relation,'NO_CHEAPER_ANSWER');
  assert.deepEqual(r.outcomes.map(o=>o.totalCost),[1450,850]);
});

test('verification cost missing is not converted to zero',()=>{
  const x=fresh();delete x.evidence[0].verificationCost;
  const r=evaluate(x);
  assert.equal(r.costComparison.relation,'UNDETERMINED');
  assert.deepEqual(r.outcomes.map(o=>o.totalCost),[null,null]);
});

test('missing branch delay cost leaves comparison undetermined',()=>{
  const x=fresh();delete x.jobs[2].delayCostPerMin;
  const r=evaluate(x);
  assert.equal(r.costComparison.relation,'UNDETERMINED');
  assert.equal(r.outcomes[1].plan.delayCost,null);
  assert.equal(r.outcomes[1].totalCost,null);
});

test('when one answer has no modeled outage, its delay cost is zero',()=>{
  const x=fresh();x.jobs.pop();
  const r=evaluate(x);
  assert.equal(r.outcomes[1].plan.state,'NO_MODELED_OUTAGE');
  assert.equal(r.outcomes[1].totalCost,250);
  assert.equal(r.outcomes[1].plan.delayCost,0);
});

test('no robust single shift: verified independent outcome may still offer a conditional plan',()=>{
  const x=fresh();x.jobs[1].maxDelayMin=0;
  const r=evaluate(x);
  assert.equal(r.immediatePlan.state,'NO_FEASIBLE_SINGLE_DELAY');
  assert.equal(r.costComparison.relation,'UNDETERMINED');
  assert.equal(r.outcomes[0].plan.state,'NO_FEASIBLE_SINGLE_DELAY');
  assert.equal(r.outcomes[1].plan.state,'FEASIBLE_SINGLE_DELAY');
  assert.equal(r.outcomes[1].plan.shift.delayMin,15);
  assert.equal(r.outcomes[1].savingsVsImmediate,null);
});

test('incomplete inventory never yields complete cost comparison or break-even probability',()=>{
  const x=fresh();x.coverageComplete=false;
  const r=evaluate(x);
  assert.equal(r.costComparison.relation,'UNDETERMINED');
  assert.equal(r.costComparison.breakEven,null);
  assert.equal(r.immediatePlan.state,'INSUFFICIENT_MODEL');
  assert.ok(r.outcomes.every(o=>o.plan.state==='INSUFFICIENT_MODEL'));
});

test('no decision-changing question returns the immediate plan with no invented outcomes',()=>{
  const x=fresh();x.scenarios=x.scenarios.filter(s=>s.id==='independent');
  const r=evaluate(x);
  assert.equal(r.question,null);
  assert.deepEqual(r.outcomes,[]);
  assert.equal(r.immediatePlan.delayCost,150);
});

test('overflow in combined costs returns unknown instead of Infinity or fake zero',()=>{
  const x=fresh();x.evidence[0].verificationCost=Number.MAX_VALUE;
  x.jobs[1].delayCostPerMin=Number.MAX_VALUE/(2*x.horizonMin);
  const r=evaluate(x);
  assert.equal(r.outcomes[0].totalCost,null);
  assert.equal(r.costComparison.relation,'UNDETERMINED');
  assert.doesNotThrow(()=>JSON.stringify(r));
});

test('verification can be less expensive in every modeled outcome when robust plan is restrictive',()=>{
  const x=fresh();
  x.scenarios[0].paths=x.scenarios[0].paths.filter(p=>p.id!=='C');
  x.scenarios[1].paths=[
    {id:'A',name:'Route A',resourceIds:['R-A']},
    {id:'C',name:'Route C',resourceIds:['R-C']},
  ];
  x.jobs[0].maxDelayMin=120;
  const r=evaluate(x);
  assert.equal(r.immediatePlan.shift.jobId,'J101');
  assert.equal(r.immediatePlan.delayCost,1050);
  assert.deepEqual(r.outcomes.map(o=>o.totalCost),[400,550]);
  assert.equal(r.costComparison.relation,'CHEAPER_IN_ALL_ANSWERS');
  assert.equal(r.costComparison.breakEven,null);
});
