import { demoModel } from './engine/planning.mjs';
import { prepareInventoryAnalysis } from './engine/inventory.ts';
import { compileGraphWorlds } from './engine/graph.ts';
import { analyzeGraphCapacity, optimizeGraphSchedule } from './engine/capacity.ts';

const worldIds={independent:'world:E-001=no','shared-ac':'world:E-001=yes'};
const bound=(v,name)=>{if(!Number.isSafeInteger(v)||v<1||v>1000000)throw Error(name+' must be an integer from 1 to 1,000,000.');return v;};
const lookup=(report,id)=>report.scenarios.find(s=>s.scenarioId===id);
const coincides=(modelOutages,nativeIntervals,horizon)=>{
  const cuts=[...new Set([0,horizon,...modelOutages.flatMap(o=>[o.startMin,o.endMin]),...nativeIntervals.flatMap(i=>[i.startMin,i.endMin])])].sort((a,b)=>a-b);
  return cuts.slice(0,-1).every(t=>modelOutages.some(o=>o.startMin<=t&&t<o.endMin)===nativeIntervals.some(i=>i.startMin<=t&&t<i.endMin&&!i.route));
};
/** Synthetic 5-device fixture + the exact saved/sample maintenance windows.
 * Explicit per-link capacity assumptions; no telemetry or writes. */
export function createCapacityTwin(workspace,fixture,{demand=7000,perLink=10000}={}){
  bound(demand,'Demand');bound(perLink,'Cable capacity');
  const model=demoModel(fixture);
  const jobs=workspace.jobs.map(j=>({...j,sourceVersion:j.sourceVersion??'workspace',maxDelayMin:j.maxDelayMin??0}));
  const {graph}=prepareInventoryAnalysis(model.snapshot,{...model.plan,
    horizonStart:workspace.horizonStart,horizonMin:workspace.horizonMin,stepMin:workspace.stepMin,currency:workspace.currency,
    jobs,hypothesisCoverageComplete:workspace.coverageComplete},model.policy);
  const version=model.snapshot.snapshotId;
  const profile={serviceId:graph.serviceId,topologyVersion:version,asOf:model.policy.asOf,maxAgeMin:60,coverageAttested:true,
    demandMbps:demand,demandObservedAt:model.snapshot.capturedAt,links:graph.links.map(l=>({linkId:l.id,capacityMbps:perLink,reservedMbps:0,observedAt:model.snapshot.capturedAt,lastChangedAt:model.snapshot.capturedAt}))};
  const worlds=compileGraphWorlds(graph).worlds;
  const current=analyzeGraphCapacity(graph,profile,version);
  // Only use the fixture if it reproduces the current model's complete outage intervals.
  if(workspace.current.scenarios.length!==current.scenarios.length||workspace.current.scenarios.some(s=>{
    const n=lookup(current,worldIds[s.scenarioId]);return !n||!coincides(s.outages,n.intervals,workspace.horizonMin);
  }))throw Error('The capacity fixture does not reproduce this connectivity model. No capacity claim is available.');
  let proposal=null;
  if(workspace.proposal){
    const revised={...graph,jobs:graph.jobs.map(j=>({...j,startMin:workspace.proposal.jobs.find(p=>p.id===j.id).startMin,maxDelayMin:0}))};
    const report=analyzeGraphCapacity(revised,profile,version);
    if(workspace.proposal.scenarios.some(s=>!coincides(s.outages,lookup(report,worldIds[s.scenarioId]).intervals,workspace.horizonMin)))throw Error('Connectivity proposal differs from capacity fixture.');
    proposal={jobs:revised.jobs,report};
  }
  return {graph,profile,version,worlds,current:{jobs:graph.jobs,report:current},proposal,demand,perLink};
}
export function optimizeCapacityTwin(twin,{windowEndMin=twin.graph.horizonMin}={}){
  if(!Number.isSafeInteger(windowEndMin)||windowEndMin<1||windowEndMin>twin.graph.horizonMin)throw Error('Choose a whole-minute latest finish inside the simulation horizon.');
  const outside=twin.graph.jobs.filter(j=>j.startMin+j.durationMin>windowEndMin);
  if(outside.length)return {search:{searchStatus:'WINDOW_CONSTRAINT_VIOLATION',candidatesChecked:0,plan:null,outsideJobIds:outside.map(j=>j.id)},optimized:null};
  const graph={...twin.graph,jobs:twin.graph.jobs.map(j=>({...j,maxDelayMin:Math.min(j.maxDelayMin,windowEndMin-j.startMin-j.durationMin)}))};
  const search=optimizeGraphSchedule(graph,twin.profile,twin.version,{maxCandidates:3000,maxMovedJobs:2});
  if(!search.plan?.modelVerified)return {search,optimized:null};
  const moves=new Map(search.plan.moves.map(m=>[m.jobId,m.newStartMin]));
  const jobs=twin.graph.jobs.map(j=>({...j,startMin:moves.get(j.id)??j.startMin,maxDelayMin:0}));
  if(jobs.some(j=>j.startMin+j.durationMin>windowEndMin))throw Error('Optimized schedule exceeds the latest finish.');
  const report=analyzeGraphCapacity({...graph,jobs},twin.profile,twin.version);
  if(report.status!=='FEASIBLE_IN_ALL_MODELED_WORLDS')throw Error('Optimized schedule failed the independent recheck.');
  return {search,optimized:{jobs,report}};
}
