import {performance} from 'node:perf_hooks';
import {cpus,totalmem} from 'node:os';
import {readFileSync} from 'node:fs';
import {scopeServiceGraph} from './scope.ts';
import {prepareInventoryAnalysis} from './inventory.ts';
import {buildGraphAnalysisInput} from './graph.ts';
import {analyzeMaintenance,validateInput} from './index.ts';
import {optimizeMaintenanceSchedule} from './scheduler.ts';
import {analyzeCapacity} from './capacity.ts';
import {evaluateEvidenceCosts} from './evidence-cost.ts';
import {evaluateVerificationDecision} from './decision.ts';
import {reference,expandedGraph,inventoryFromGraph,highPathInput} from './fixtures/scale-fixtures.mjs';
const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const iterations=process.argv[2]===undefined?15:Number(process.argv[2]);
if(!Number.isSafeInteger(iterations)||iterations<1||iterations>100)throw Error('Iterations must be 1–100.');
const rounded=x=>Math.round(x*1000)/1000;
const mib=x=>rounded(x/(1024*1024));
const quantile=(sorted,p)=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
const jobs=highPathInput(),base=reference();
const scheduling=load('./fixtures/multi-shift-input.json');
const capacity=load('./fixtures/capacity-demo-input.json');
const evidence=load('../shared/fixtures/demo-input.json'),cost=load('./fixtures/evidence-cost-demo-profile.json');
const large=expandedGraph(5000),snapshot=inventoryFromGraph(large);
const {nodes,links,...plan}=large;
const boundPlan={...plan,inventorySnapshotId:snapshot.snapshotId};
const policy={asOf:'2026-12-19T12:10:00Z',maxSnapshotAgeMin:60,maxPhysicalAgeMin:1440};
function scopeAndAnalyze(){
 const p=prepareInventoryAnalysis(snapshot,boundPlan,policy);
 const s=scopeServiceGraph(p.graph);
 if(!s.report.fitsGraphSizeLimits)throw Error('Unexpected scope size.');
 const a=analyzeMaintenance(buildGraphAnalysisInput(s.graph));
 return {originalNodes:s.report.originalNodes,retainedNodes:s.report.retainedNodes,retainedLinks:s.report.retainedLinks,
  status:a.status,delayMin:a.shift?.delayMin??null};
}
const cases=[
 {name:'v1-v2 reference graph',size:{nodes:5,links:6,worlds:2},run:()=>{
  const a=analyzeMaintenance(buildGraphAnalysisInput(base));return {status:a.status,delayMin:a.shift?.delayMin??null};}},
 {name:'v1 structural boundary',size:{worlds:8,pathsPerWorld:64,jobs:24,concurrentJobs:8},run:()=>{
  const a=analyzeMaintenance(jobs);return {status:a.status,delayMin:a.shift?.delayMin??null};}},
 {name:'v4 bounded scheduler',size:{jobs:scheduling.jobs.length,candidateBudget:3000},run:()=>{
  const a=optimizeMaintenanceSchedule(scheduling,analyzeMaintenance,{maxCandidates:3000,maxMovedJobs:2});
  return {status:a.searchStatus,candidatesChecked:a.candidatesChecked};}},
 {name:'v6 capacity',size:{nodes:capacity.graph.nodes.length,links:capacity.graph.links.length},run:()=>{
  const a=analyzeCapacity(capacity.graph,capacity.profile,capacity.expectedTopologyVersion,buildGraphAnalysisInput,validateInput);
  return {status:a.status,shortfallMin:a.scenarios[0].shortfallMin};}},
 {name:'v7 evidence cost',size:{methods:cost.methods.length,worlds:evidence.scenarios.length},run:()=>{
  const a=evaluateEvidenceCosts(evidence,cost,cost.planVersion,analyzeMaintenance,evaluateVerificationDecision,validateInput);
  return {method:a.selectedQuestionMethodId,relation:a.decision.costComparison.relation};}},
 {name:'v8 5,000-node inventory to service analysis',size:{nodes:large.nodes.length,links:large.links.length},run:scopeAndAnalyze},
];
const results=[];
for(const c of cases){
 for(let i=0;i<2;i++)c.run();
 const elapsed=[],heapDeltas=[],rssSamples=[];
 let sample;
 for(let i=0;i<iterations;i++){
  const before=process.memoryUsage(),start=performance.now();
  sample=c.run();
  elapsed.push(performance.now()-start);
  const after=process.memoryUsage();
  heapDeltas.push(after.heapUsed-before.heapUsed);
  rssSamples.push(before.rss,after.rss);
 }
 elapsed.sort((a,b)=>a-b);
 const maxHeapDelta=Math.max(...heapDeltas);
 results.push({case:c.name,size:c.size,iterations,minMs:rounded(elapsed[0]),
  medianMs:rounded(quantile(elapsed,.5)),p95Ms:rounded(quantile(elapsed,.95)),maxMs:rounded(elapsed.at(-1)),
  largestObservedHeapDeltaMiB:mib(maxHeapDelta),maxSampledProcessRssMiB:mib(Math.max(...rssSamples)),example:sample});
}
console.log(JSON.stringify({synthetic:true,capturedAt:new Date().toISOString(),environment:{node:process.version,platform:process.platform,
  arch:process.arch,cpu:cpus()[0]?.model??'unknown',totalHostMemoryMiB:mib(totalmem())},iterations,warmupsPerCase:2,results,
  notes:['Local measurements, not Forge runtime or production SLA. No timing threshold is asserted in tests.',
    'RSS is total process resident memory sampled before/after calls, not true per-operation peak. Heap delta reflects GC and retained allocations.',
    'Structural boundary case uses repeated synthetic path dependencies; it is not a worst-case runtime proof.',
    'Large inventory is an intentionally removable spur; arbitrary large relevant service graphs still hit explicit limits.']},null,2));
