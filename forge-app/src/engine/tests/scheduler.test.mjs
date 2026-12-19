import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeMaintenance} from '../index.ts';
import {optimizeMaintenanceSchedule,ScheduleError} from '../scheduler.ts';
const demo=JSON.parse(readFileSync(new URL('../fixtures/multi-shift-input.json',import.meta.url),'utf8'));
const sharedDemo=JSON.parse(readFileSync(new URL('../../shared/fixtures/demo-input.json',import.meta.url),'utf8'));
const fresh=()=>structuredClone(demo);
const optimize=(input,options)=>optimizeMaintenanceSchedule(input,analyzeMaintenance,options);
function verify(input,plan) {
  const moves=new Map(plan.moves.map(m=>[m.jobId,m]));
  const changed={...input,jobs:input.jobs.map(j=>({...j,startMin:moves.get(j.id)?.newStartMin??j.startMin,maxDelayMin:0}))};
  const r=analyzeMaintenance(changed);
  assert.ok(r.scenarioResults.every(s=>s.outageMin===0));
  return r;
}
test('two-shift plan fixes outage when no single-job delay is feasible',()=>{
  const input=fresh(),original=JSON.stringify(input);
  assert.equal(analyzeMaintenance(input).shift,null);
  assert.equal(analyzeMaintenance(input).scenarioResults[0].outageMin,20);
  const r=optimize(input);
  assert.equal(r.searchStatus,'FEASIBLE_PLAN');
  assert.deepEqual(r.plan.moves.map(m=>[m.jobId,m.delayMin]),[['A1',10],['A2',10]]);
  assert.equal(r.plan.totalDelayMin,20);
  assert.equal(r.plan.totalDelayCost,200);
  assert.equal(r.optimalWithinModeledSearchSpace,true);
  assert.equal(verify(input,r.plan).status,'SAFE_IN_MODEL');
  assert.equal(JSON.stringify(input),original);
});
test('single-job search honestly reports no feasible plan within specified bounds',()=>{
  const r=optimize(fresh(),{maxMovedJobs:1});
  assert.equal(r.searchStatus,'NO_FEASIBLE_PLAN_WITHIN_BOUNDS');
  assert.equal(r.plan,null);
});
test('candidate budget does not falsely declare impossibility',()=>{
  const r=optimize(fresh(),{maxCandidates:1});
  assert.equal(r.searchStatus,'SEARCH_LIMIT_REACHED');
  assert.equal(r.candidatesChecked,1);
  assert.equal(r.plan,null);
  assert.equal(r.optimalWithinModeledSearchSpace,false);
});
test('when all allowed windows are zero the finite search has no solution',()=>{
  const x=fresh();x.jobs.forEach(j=>j.maxDelayMin=0);
  const r=optimize(x);
  assert.equal(r.searchStatus,'NO_FEASIBLE_PLAN_WITHIN_BOUNDS');
  assert.equal(r.candidatesChecked,0);
});
test('schedule objective can prefer fewer changes or less total delay',()=>{
  const x=structuredClone(sharedDemo);
  x.scenarios[0].paths=x.scenarios[0].paths.filter(p=>p.id!=='C');
  x.scenarios[1].paths=[{id:'A',name:'A',resourceIds:['R-A']},{id:'C',name:'C',resourceIds:['R-C']}];
  x.jobs[0].maxDelayMin=120;
  const intervention=optimize(x,{objective:'MIN_MOVED_JOBS'});
  const total=optimize(x,{objective:'MIN_TOTAL_DELAY'});
  assert.deepEqual(intervention.plan.moves.map(m=>[m.jobId,m.delayMin]),[['J101',105]]);
  assert.equal(intervention.plan.totalDelayMin,105);
  assert.deepEqual(total.plan.moves.map(m=>[m.jobId,m.delayMin]),[['J102',30],['J103',15]]);
  assert.equal(total.plan.totalDelayMin,45);
  verify(x,total.plan);verify(x,intervention.plan);
});
test('an already safe bounded model needs no changes',()=>{
  const x=fresh();x.jobs=[];
  const r=optimize(x);
  assert.equal(r.searchStatus,'NO_CHANGE_NEEDED');
  assert.deepEqual(r.plan.moves,[]);
  assert.equal(r.plan.totalDelayCost,0);
});
test('incomplete model returns a conditional plan, never a verified safe result',()=>{
  const x=fresh();x.coverageComplete=false;
  const r=optimize(x);
  assert.equal(r.searchStatus,'INSUFFICIENT_MODEL');
  assert.equal(r.plan.modelVerified,false);
  assert.equal(r.plan.totalDelayMin,20);
});
test('empty topology coverage produces insufficient model and no plan',()=>{
  const x=fresh();x.coverageComplete=false;x.scenarios=[];
  const r=optimize(x);
  assert.equal(r.searchStatus,'INSUFFICIENT_MODEL');
  assert.equal(r.plan,null);
});
test('unknown move cost is null, not zero',()=>{
  const x=fresh();delete x.jobs[0].delayCostPerMin;
  const r=optimize(x);
  assert.equal(r.plan.moves[0].delayCost,null);
  assert.equal(r.plan.totalDelayCost,null);
});
test('deterministic ordering under shuffled job input',()=>{
  const x=fresh(),y=fresh();y.jobs.reverse();
  assert.deepEqual(optimize(x),optimize(y));
});
test('invalid search options fail explicitly',()=>{
  for(const options of [{maxMovedJobs:3},{maxCandidates:0},{maxCandidates:10001},{objective:'BAD'}]) {
    assert.throws(()=>optimize(fresh(),options),e=>e instanceof ScheduleError&&e.code==='INVALID_INPUT');
  }
});
test('bounded optimizer matches independent random brute-force oracle for both objectives',()=>{
  let seed=12983;
  const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  function safe(input,delays) {
    for(const scenario of input.scenarios) {
      for(let t=0;t<input.horizonMin;t++) {
        const affected=new Set(input.jobs.filter((j,i)=>j.startMin+delays[i]<=t&&t<j.startMin+delays[i]+j.durationMin).flatMap(j=>j.affectedResourceIds));
        if(scenario.paths.every(p=>p.resourceIds.some(r=>affected.has(r))))return false;
      }
    }
    return true;
  }
  function oracle(input,objective) {
    const valid=[];
    function visit(delays) {
      const moved=delays.filter(d=>d>0).length;
      if(moved>2)return;
      if(delays.length===input.jobs.length) {
        if(safe(input,delays)) valid.push({moved,total:delays.reduce((a,b)=>a+b,0)});
        return;
      }
      const j=input.jobs[delays.length];
      for(let d=0;d<=Math.min(j.maxDelayMin,input.horizonMin-j.startMin-j.durationMin);d+=input.stepMin)visit([...delays,d]);
    }
    visit([]);
    valid.sort((a,b)=>objective==='MIN_MOVED_JOBS'?a.moved-b.moved||a.total-b.total:a.total-b.total||a.moved-b.moved);
    return valid[0]??null;
  }
  for(let i=0;i<120;i++) {
    const x=fresh();x.horizonMin=8;x.stepMin=1;
    for(const j of x.jobs) {
      j.startMin=random(5);j.durationMin=1+random(3);j.maxDelayMin=random(3);
    }
    for(const objective of ['MIN_MOVED_JOBS','MIN_TOTAL_DELAY']) {
      const expected=oracle(x,objective);
      const actual=optimize(x,{objective});
      assert.deepEqual(actual.plan?{moved:actual.plan.movedJobCount,total:actual.plan.totalDelayMin}:null,expected);
      if(actual.plan) verify(x,actual.plan);
      assert.notEqual(actual.searchStatus,'SEARCH_LIMIT_REACHED');
    }
  }
});
