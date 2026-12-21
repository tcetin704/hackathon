// Offline, single-demand research simulation. No Jira access, live routing, or telemetry.
import {analyzeGraphCapacity,optimizeGraphSchedule} from './engine/capacity.ts';
export const DEFAULT_DEMAND={abilene:'CHINng_ATLAM5',geant:'ny1.ny_il1.il'};
const HORIZON=240,STEP=15,DURATION=60;
const grid=n=>Number.isSafeInteger(n)&&n>=0&&n<=HORIZON-DURATION&&n%STEP===0;
export function defaultHistoricalInputs(dataset,id=DEFAULT_DEMAND[dataset.id]){
  const demand=dataset.demands.find(d=>d.id===id);
  if(!demand)throw Error('Demand record not found.');
  const nearby=dataset.links.filter(l=>l.from===demand.from||l.to===demand.from);
  const choices=[...nearby,...dataset.links.filter(l=>!nearby.includes(l))];
  return {demandId:id,demandMbps:demand.demandMbps,links:choices.slice(0,2).map(l=>l.id),starts:[0,15]};
}
export function analyzeHistoricalDemo(dataset,settings){
  const demand=dataset.demands.find(d=>d.id===settings.demandId);
  if(!demand||!Number.isSafeInteger(settings.demandMbps)||settings.demandMbps<1||settings.demandMbps>1000000000)throw Error('Choose a positive integer demand in Mbps.');
  if(settings.links.length!==2||new Set(settings.links).size!==2||settings.links.some(id=>!dataset.links.some(l=>l.id===id)))throw Error('Choose two different maintenance links.');
  if(settings.starts.length!==2||!settings.starts.every(grid))throw Error('Choose valid maintenance start times.');
  // Fixed simulation clock; not a claim of current inventory verification.
  const clock=dataset.year+'-01-01T00:00:00Z',version='sndlib-'+dataset.id+'-demo';
  const graph={contractVersion:'1',serviceId:demand.id,horizonStart:clock,horizonMin:HORIZON,stepMin:STEP,currency:'TRY',
    hypothesisCoverageComplete:true,sourceNodeId:demand.from,targetNodeId:demand.to,
    nodes:dataset.nodes.map(({id,name})=>({id,name})),links:dataset.links.map(({capacityMbps,...l})=>({...l})),
    hypotheses:[],evidence:[],jobs:settings.links.map((id,i)=>({id:'J'+(i+1),issueKey:'DEMO-'+(i+1),startMin:settings.starts[i],durationMin:DURATION,
      maxDelayMin:90,delayCostPerMin:10,affectedResourceIds:['link:'+id],sourceVersion:version}))};
  const profile={serviceId:demand.id,topologyVersion:version,asOf:clock,maxAgeMin:60,coverageAttested:true,
    demandMbps:settings.demandMbps,demandObservedAt:clock,links:dataset.links.map(l=>({linkId:l.id,capacityMbps:l.capacityMbps,reservedMbps:0,observedAt:clock,lastChangedAt:clock}))};
  const current=analyzeGraphCapacity(graph,profile,version);
  return {graph,profile,version,current,demand};
}
export function optimizeHistoricalDemo(model,windowEndMin=HORIZON){
  if(!Number.isSafeInteger(windowEndMin)||windowEndMin<1||windowEndMin>HORIZON)throw Error('Choose a valid maintenance end.');
  const outside=model.graph.jobs.filter(j=>j.startMin+j.durationMin>windowEndMin);
  if(outside.length)return {search:{searchStatus:'WINDOW_CONSTRAINT_VIOLATION',plan:null,candidatesChecked:0},revised:null};
  const graph={...model.graph,jobs:model.graph.jobs.map(j=>({...j,maxDelayMin:Math.min(j.maxDelayMin,windowEndMin-j.startMin-j.durationMin)}))};
  const search=optimizeGraphSchedule(graph,model.profile,model.version,{maxCandidates:3000,maxMovedJobs:2});
  if(!search.plan?.modelVerified)return {search,revised:null};
  const moves=new Map(search.plan.moves.map(m=>[m.jobId,m.newStartMin]));
  const jobs=graph.jobs.map(j=>({...j,startMin:moves.get(j.id)??j.startMin,maxDelayMin:0}));
  if(jobs.some(j=>j.startMin+j.durationMin>windowEndMin))throw Error('Plan outside maintenance window.');
  const report=analyzeGraphCapacity({...graph,jobs},model.profile,model.version);
  if(report.status!=='FEASIBLE_IN_ALL_MODELED_WORLDS')throw Error('Plan failed capacity recheck.');
  return {search,revised:{jobs,report}};
}
