import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateVerificationCost,evaluateEvidenceCosts,EvidenceCostError} from '../evidence-cost.ts';
import {analyzeMaintenance,validateInput} from '../index.ts';
import {evaluateVerificationDecision} from '../decision.ts';
const original=JSON.parse(readFileSync(new URL('../../shared/fixtures/demo-input.json',import.meta.url),'utf8'));
const version='plan-1';
const method=(id='remote',changes={})=>({methodId:id,evidenceId:'E-001',name:id,qualification:'ATTESTED',
 elapsedMin:30,staffMinutes:30,hourlyLaborRateMinor:30000,travelCostMinor:0,equipmentCostMinor:5000,
 externalServiceCostMinor:5000,serviceImpactMin:0,serviceImpactRatePerMinMinor:null,...changes});
const profile=(input=original)=>({serviceId:input.serviceId,planVersion:version,currency:input.currency,minorUnitsPerMajor:100,
 methods:[method(),method('field',{elapsedMin:180,staffMinutes:180,travelCostMinor:20000})],
 windows:[{evidenceId:'E-001',availableBeforeDecisionMin:240}],
 jobDelayRates:input.jobs.map(j=>({jobId:j.id,coordinationPerMinMinor:400,standbyPerMinMinor:600,contractualDelayPerMinMinor:0}))});
const calc=(p=profile(),i=structuredClone(original),v=version)=>evaluateEvidenceCosts(i,p,v,analyzeMaintenance,evaluateVerificationDecision,validateInput);
test('component calculation matches exact reference 250 USD and V3 economics',()=>{
 const r=calc();
 const remote=r.methods.find(m=>m.methodId==='remote');
 assert.equal(remote.laborMinor,15000);assert.equal(remote.totalMinor,25000);
 assert.equal(r.selectedQuestionMethodId,'remote');
 assert.equal(r.decision.costComparison.immediateDelayCost,750);
 assert.deepEqual(r.decision.outcomes.map(o=>o.totalCost),[1000,400]);
 assert.equal(r.decision.costComparison.breakEven.requiredProbability,5/12);
 assert.equal(r.eligibleAlternativesForQuestion.length,2);
 const field=r.methods.find(m=>m.methodId==='field');assert.equal(field.totalMinor,120000);
 assert.deepEqual(r.eligibleAlternativesForQuestion.find(m=>m.methodId==='field').outcomes.map(o=>o.totalCostMajor),[1950,1350]);
});
test('multi-staff labor is aggregate staff-minutes and rounds upward exactly',()=>{
 const m=method('fraction',{staffMinutes:61,hourlyLaborRateMinor:101,elapsedMin:30,equipmentCostMinor:0,externalServiceCostMinor:0});
 const r=calculateVerificationCost(m,30);assert.equal(r.laborMinor,103);assert.equal(r.totalMinor,103);
});
test('verification service impact is explicit duration times unit cost',()=>{
 const m=method('impact',{serviceImpactMin:10,serviceImpactRatePerMinMinor:500});
 assert.equal(calculateVerificationCost(m,60).impactMinor,5000);
 assert.equal(calculateVerificationCost(m,60).totalMinor,30000);
});
test('unknown component remains null, explicit zero quantity is zero',()=>{
 const m=method('missing',{travelCostMinor:null});
 const r=calculateVerificationCost(m,60);assert.equal(r.totalMinor,null);assert.equal(r.eligibility,'UNKNOWN_COST');
 m.travelCostMinor=0;m.staffMinutes=0;m.hourlyLaborRateMinor=null;
 assert.equal(calculateVerificationCost(m,60).laborMinor,0);
 assert.equal(calculateVerificationCost(m,60).impactMinor,0);
});
test('late or unqualified cheaper method is not selected',()=>{
 const p=profile();p.methods=[method('late',{elapsedMin:300,staffMinutes:0,equipmentCostMinor:0,externalServiceCostMinor:0}),
 method('unqualified',{qualification:'UNVERIFIED',staffMinutes:0,equipmentCostMinor:0,externalServiceCostMinor:0}),method('qualified')];
 const r=calc(p);assert.equal(r.selectedQuestionMethodId,'qualified');
 assert.deepEqual(r.methods.map(m=>m.eligibility),['TOO_LATE','ELIGIBLE','UNVERIFIED_METHOD']);
});
test('unknown timing cannot be selected; exact deadline is allowed',()=>{
 const p=profile();p.windows=[];let r=calc(p);
 assert.equal(r.selectedQuestionMethodId,null);assert.equal(r.decision.costComparison.relation,'UNDETERMINED');
 p.windows=[{evidenceId:'E-001',availableBeforeDecisionMin:30}];r=calc(p);
 assert.equal(r.selectedQuestionMethodId,'remote');assert.equal(r.methods.find(m=>m.methodId==='field').eligibility,'TOO_LATE');
 p.methods[0].elapsedMin=null;assert.equal(calc(p).selectedQuestionMethodId,null);
});
test('missing parametric rates or methods do not fall back to legacy estimates',()=>{
 const p=profile();p.methods=[];p.jobDelayRates=[];
 const r=calc(p);assert.equal(r.decision.question.verificationCost,null);
 assert.equal(r.decision.immediatePlan.delayCost,null);assert.equal(r.decision.costComparison.relation,'UNDETERMINED');
});
test('unknown delay component keeps the selected shift cost unknown',()=>{
 const p=profile();p.jobDelayRates.find(j=>j.jobId==='J102').standbyPerMinMinor=null;
 const r=calc(p);assert.equal(r.decision.immediatePlan.delayCost,null);
 assert.equal(r.decision.costComparison.relation,'UNDETERMINED');
});
test('free attested verification is permitted and no probabilities invented',()=>{
 const p=profile();p.methods=[method('free',{staffMinutes:0,travelCostMinor:0,equipmentCostMinor:0,externalServiceCostMinor:0})];
 const r=calc(p);assert.equal(r.methods[0].totalMinor,0);
 assert.equal(r.decision.costComparison.relation,'CHEAPER_IN_SOME_WITHOUT_EXTRA_COST');
 assert.equal(r.decision.costComparison.breakEven,null);
});
test('tie breaks by elapsed time then stable method ID, regardless of order',()=>{
 const p=profile();p.methods=[method('z'),method('slow',{elapsedMin:40}),method('a')];
 const a=calc(p);assert.equal(a.selectedQuestionMethodId,'a');
 p.methods.reverse();p.jobDelayRates.reverse();assert.deepEqual(calc(p),a);
});
test('incomplete topology is not cured by a complete price profile',()=>{
 const i=structuredClone(original);i.coverageComplete=false;
 const r=calc(profile(i),i);assert.equal(r.decision.costComparison.relation,'UNDETERMINED');
 assert.ok(r.eligibleAlternativesForQuestion.every(m=>m.outcomes.every(o=>o.totalCostMajor===null)));
});
test('no question yields no verification selection in decision',()=>{
 const i=structuredClone(original);i.jobs=[];
 const r=calc(profile(i),i);assert.equal(r.selectedQuestionMethodId,null);assert.deepEqual(r.eligibleAlternativesForQuestion,[]);
});
test('scope, version, currency, duplicate, negative and fractional inputs rejected',()=>{
 const p=profile();
 const bad=[
  p=>p.currency='EUR',p=>p.serviceId='else',p=>p.minorUnitsPerMajor=7,
  p=>p.methods.push(p.methods[0]),p=>p.methods[0].evidenceId='unknown',p=>p.methods[0].hourlyLaborRateMinor=0.5,
  p=>p.windows.push(p.windows[0]),p=>p.jobDelayRates.push(p.jobDelayRates[0]),
  p=>p.jobDelayRates[0].coordinationPerMinMinor=-1,p=>p.methods[0].elapsedMin=-3,
 ];
 for(const f of bad){const q=structuredClone(p);f(q);assert.throws(()=>calc(q),e=>e instanceof EvidenceCostError&&e.code==='INVALID_INPUT');}
 assert.throws(()=>calc(p,original,'other'),e=>e instanceof EvidenceCostError&&e.code==='STALE_INPUT');
});
test('overflow rejected with a bound instead of Infinity or lost precision',()=>{
 const m=method('overflow',{staffMinutes:1_000_000,hourlyLaborRateMinor:1_000_000_000});
 assert.throws(()=>calculateVerificationCost(m,60),e=>e instanceof EvidenceCostError&&e.code==='LIMIT_EXCEEDED');
});
test('currency scale is explicit and input is not mutated',()=>{
 const i=structuredClone(original),p=profile(i);p.minorUnitsPerMajor=1000;
 const before=JSON.stringify([i,p]),r=calc(p,i);
 assert.equal(r.decision.costComparison.immediateDelayCost,75);assert.equal(r.methods.find(m=>m.methodId==='remote').totalMinor,25000);
 assert.equal(JSON.stringify([i,p]),before);
});
