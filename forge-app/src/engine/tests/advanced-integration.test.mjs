import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAdvancedDemo } from '../../advanced-engine.mjs';
const load = p=>JSON.parse(readFileSync(new URL('../fixtures/'+p,import.meta.url),'utf8'));
const fixtures={inventory:load('netbox-inventory-demo.json'),capacity:load('capacity-demo-input.json'),costs:load('evidence-cost-demo-profile.json')};
function run(payload){const r=runAdvancedDemo(payload,fixtures);assert.equal(r.ok,true,JSON.stringify(r));return r;}
test('advanced resolver: one reference model connects all eight modules',()=>{
  const before=JSON.stringify(fixtures),r=run({});
  assert.equal(r.synthetic,true);
  assert.equal(r.connectivity.status,'CONFIRMED_OUTAGE');
  assert.deepEqual(r.connectivity.scenarioResults.map(s=>s.outageMin),[60,15]);
  assert.equal(r.connectivity.shift.delayMin,75);
  assert.equal(r.inventory.assessment.coverageComplete,true);
  assert.equal(r.inventory.drift.requiresReanalysis,true);
  assert.equal(r.inventory.drift.topologyChanged,true);
  assert.equal(r.costs.selectedQuestionMethodId,'remote');
  assert.equal(r.costs.decision.costComparison.immediateDelayCost,750);
  assert.equal(r.costs.decision.costComparison.bestCaseSavings,350);
  assert.equal(r.costs.decision.costComparison.worstCaseSavings,-250);
  assert.equal(r.schedule.searchStatus,'FEASIBLE_PLAN');
  assert.equal(r.proposal.modelFeasible,true);
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
  assert.equal(JSON.stringify(fixtures),before);
});
test('reachable backup with insufficient bandwidth is still risky',()=>{
  const r=run({mode:'capacity'});
  assert.equal(r.connectivity.status,'SAFE_IN_MODEL');
  assert.equal(r.capacity.status,'RISK_IN_MODELED_WORLDS');
  assert.equal(r.capacity.scenarios[0].shortfallMin,30);
  assert.equal(r.capacity.scenarios[0].intervals[1].shortfallMbps,1000);
});
test('capacity risk disappears when fixture demand fits',()=>{
  const r=run({mode:'capacity',demandMbps:6000});
  assert.equal(r.capacity.status,'FEASIBLE_IN_ALL_MODELED_WORLDS');
});
test('increased demand blocks capacity-verified recommendation despite connectivity-only proposal',()=>{
  const r=run({demandMbps:15000});
  assert.equal(r.connectivity.shift.modelVerified,true);
  assert.equal(r.schedule.searchStatus,'NO_FEASIBLE_PLAN_WITHIN_BOUNDS');
  assert.equal(r.proposal,null);
});
test('stale evidence propagates across inventory, capacity and cost',()=>{
  const r=run({mode:'stale'});
  assert.equal(r.inventory.assessment.coverageComplete,false);
  assert.equal(r.capacity.status,'INSUFFICIENT_EVIDENCE');
  assert.equal(r.costs.decision.costComparison.relation,'UNDETERMINED');
  assert.equal(r.schedule.searchStatus,'INSUFFICIENT_MODEL');
  assert.equal(r.proposal,null);
});
test('1,000 node synthetic inventory safely prunes irrelevant spur',()=>{
  const r=run({nodeCount:1000});
  assert.equal(r.scope.originalNodes,1000);
  assert.equal(r.scope.retainedNodes,5);
  assert.equal(r.scope.retainedLinks,6);
  assert.equal(r.connectivity.shift.delayMin,75);
  assert.equal(r.graph.nodes.length,5);
  assert.ok(JSON.stringify(r).length<150000);
});
test('invalid mode, bounds and demand are rejected',()=>{
  for(const payload of [{mode:'live'},{nodeCount:5000},{demandMbps:0},{demandMbps:3.5},{demandMbps:'7000'},{demandMbps:100001}]){
    const r=runAdvancedDemo(payload,fixtures);
    assert.equal(r.ok,false);assert.equal(r.error.code,'INVALID_INPUT');
  }
});
