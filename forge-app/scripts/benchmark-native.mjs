import fs from 'node:fs';
import assert from 'node:assert/strict';
import {buildGraphAnalysisInput} from '../src/engine/graph.ts';
import {analyzeGraphCapacity,optimizeGraphSchedule} from '../src/engine/capacity.ts';
const dataset=process.argv[2]??'geant';
const source=fs.readFileSync(dataset+'.txt','utf8');
const section=n=>source.match(new RegExp('^'+n+' \\(\\s*\\n([\\s\\S]*?)^\\)','m'))[1].trim().split('\n');
const nodes=section('NODES').map(l=>({id:l.trim().split(/\s+/)[0],name:l.trim().split(/\s+/)[0]}));
const links=section('LINKS').map(l=>{const m=l.match(/^\s*(\S+)\s+\(\s*(\S+)\s+(\S+)\s*\)\s+([\d.]+).*?\(\s*([\d.]+)/);return{id:m[1],from:m[2],to:m[3],direction:'BIDIRECTIONAL',capacity:dataset==='geant'?Number(m[5]):Number(m[4])}});
const demands=section('DEMANDS').map(l=>{const m=l.match(/^\s*(\S+)\s+\(\s*(\S+)\s+(\S+)\s*\)\s+\d+\s+([\d.]+)/);return{id:m[1],from:m[2],to:m[3],demand:Number(m[4])}});
assert.deepEqual([nodes.length,links.length,demands.length],dataset==='geant'?[22,36,462]:[12,15,132]);
const idx=new Map(nodes.map((x,i)=>[x.id,i]));
// Independent Dinic level graph/blocking flow implementation (engine uses Edmonds-Karp).
const cache=new Map();
function oracle(d,failed){
 const key=d.id+'|'+[...failed].sort().join(',');if(cache.has(key))return cache.get(key);
 const n=nodes.length,s=idx.get(d.from),t=idx.get(d.to), adj=Array.from({length:n},()=>[]);
 function add(u,v,c){adj[u].push({v,c,rev:adj[v].length});adj[v].push({v:u,c:0,rev:adj[u].length-1});}
 for(const l of links)if(!failed.has(l.id)){add(idx.get(l.from),idx.get(l.to),l.capacity);add(idx.get(l.to),idx.get(l.from),l.capacity);}
 let total=0;
 while(true){const level=Array(n).fill(-1),q=[s];level[s]=0;for(let i=0;i<q.length;i++)for(const e of adj[q[i]])if(e.c>0&&level[e.v]<0){level[e.v]=level[q[i]]+1;q.push(e.v);}if(level[t]<0)break;
 const ptr=Array(n).fill(0);function dfs(u,p){if(u===t)return p;for(;ptr[u]<adj[u].length;ptr[u]++){const e=adj[u][ptr[u]];if(e.c<=0||level[e.v]!==level[u]+1)continue;const f=dfs(e.v,Math.min(p,e.c));if(f){e.c-=f;adj[e.v][e.rev].c+=f;return f;}}return 0;}
 let p;while(p=dfs(s,1e12))total+=p;
 }cache.set(key,total);return total;
}
let seed=20261221;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/2**32*n)};
const horizon=180,clock=dataset==='geant'?'2005-01-01T00:00:00Z':'2004-01-01T00:00:00Z';
const schedules=[[]];for(let i=0;i<12;i++){const chosen=[...links],jobs=[];for(let j=0;j<3+i%3;j++){const l=chosen.splice(rnd(chosen.length),1)[0];jobs.push({id:'J'+(j+1),issueKey:'J'+(j+1),startMin:rnd(5)*15,durationMin:30+rnd(3)*15,affectedResourceIds:['link:'+l.id],maxDelayMin:60,delayCostPerMin:10,sourceVersion:'benchmark-v1'})}schedules.push(jobs)}
function failedAt(jobs,t){return new Set(jobs.filter(j=>j.startMin<=t&&t<j.startMin+j.durationMin).flatMap(j=>j.affectedResourceIds.map(r=>r.slice(5))))}
const graphFor=(d,jobs)=>({contractVersion:'1',serviceId:d.id,horizonStart:clock,horizonMin:horizon,stepMin:15,currency:'TRY',hypothesisCoverageComplete:true,hypotheses:[],evidence:[],sourceNodeId:d.from,targetNodeId:d.to,nodes,links:links.map(({capacity,...l})=>l),jobs});
const version='sndlib-'+dataset;
const profileFor=d=>({serviceId:d.id,topologyVersion:version,asOf:clock,maxAgeMin:60,coverageAttested:true,demandMbps:d.demand,demandObservedAt:clock,links:links.map(l=>({linkId:l.id,capacityMbps:l.capacity,reservedMbps:0,observedAt:clock,lastChangedAt:clock}))});
const report={dataset,nodes:nodes.length,links:links.length,demands:demands.length,schedules:schedules.length,legacyBaselineSupported:0,legacyBaselineRejected:0,legacyRejectionReasons:{},cases:0,successful:0,capacityIntervals:0,capacityMatches:0,outageMatches:0,witnessIntervals:0,witnessMatches:0,baselineFeasible:0,baselineInfeasible:0,insufficient:0,maintenanceOutageCases:0,maintenanceCapacityRiskCases:0,baselineFeasibleRiskCases:0,optimizer:{tested:0,feasible:0,verified:0,noPlan:0,baselineBlocked:0,evidenceBlocked:0,totalDelayMin:0,beforeRiskMinutes:0,afterRiskMinutes:0},failures:[],elapsedMs:0};
const start=performance.now();
for(const d of demands){try{buildGraphAnalysisInput(graphFor(d,[]));report.legacyBaselineSupported++}catch(e){report.legacyBaselineRejected++;report.legacyRejectionReasons[e.message]=(report.legacyRejectionReasons[e.message]??0)+1}}
for(let si=0;si<schedules.length;si++)for(const d of demands){
 const jobs=schedules[si],g=graphFor(d,jobs),p=profileFor(d);report.cases++;
 try{
 const r=analyzeGraphCapacity(g,p,version),s=r.scenarios[0];report.successful++;
 if(!r.coverageComplete)report.insufficient++;
 if(si===0){if(r.baselineFeasible)report.baselineFeasible++;else report.baselineInfeasible++;}
 let expectedOutage=0,risk=0;for(let t=0;t<horizon;t+=15){const f=oracle(d,failedAt(jobs,t));if(f===0)expectedOutage+=15;if(f===0||f<d.demand)risk+=15}
 if(s.outageMin===expectedOutage)report.outageMatches++;else throw Error('outage mismatch');
 for(const i of s.intervals){report.capacityIntervals++;assert.equal(i.maxDeliverableMbps,oracle(d,failedAt(jobs,i.startMin)));report.capacityMatches++;
 if(i.witnessJobIds.length){report.witnessIntervals++;const a=jobs.filter(j=>i.activeJobIds.includes(j.id));let min=Infinity;for(let m=1;m<1<<a.length;m++){const sub=a.filter((_,k)=>!!(m&(1<<k)));if(oracle(d,failedAt(sub,i.startMin))===0)min=Math.min(min,sub.length);}
 assert.equal(i.witnessJobIds.length,min);assert.equal(oracle(d,failedAt(jobs.filter(j=>i.witnessJobIds.includes(j.id)),i.startMin)),0);report.witnessMatches++}}
 if(si>0&&expectedOutage>0)report.maintenanceOutageCases++;
 if(si>0&&risk>0){report.maintenanceCapacityRiskCases++;
 if(r.baselineFeasible){report.baselineFeasibleRiskCases++;report.optimizer.tested++;report.optimizer.beforeRiskMinutes+=risk;
 const opt=optimizeGraphSchedule(g,p,version,{maxCandidates:3000,maxMovedJobs:2});
 if(opt.plan?.modelVerified){report.optimizer.feasible++;report.optimizer.totalDelayMin+=opt.plan.totalDelayMin;
 const moves=new Map(opt.plan.moves.map(m=>[m.jobId,m.newStartMin])),revised=jobs.map(j=>({...j,startMin:moves.get(j.id)??j.startMin}));let after=0;
 for(let t=0;t<horizon;t+=15){const f=oracle(d,failedAt(revised,t));if(f===0||f<d.demand)after+=15}
 assert.equal(after,0);report.optimizer.verified++;report.optimizer.afterRiskMinutes+=after;
 }else{report.optimizer.noPlan++;report.optimizer.afterRiskMinutes+=risk}
 }else{const opt=optimizeGraphSchedule(g,p,version);assert.equal(opt.searchStatus,'BASELINE_INFEASIBLE');assert.equal(opt.plan,null);report.optimizer.baselineBlocked++}
 }
 }catch(e){report.failures.push({case:report.cases,message:e.message})}
}
const d=demands[0],g=graphFor(d,[]),p=profileFor(d);
const unknown={...g,jobs:[{id:'X',issueKey:'X',startMin:0,durationMin:15,maxDelayMin:0,affectedResourceIds:['unmapped'],sourceVersion:'1'}]};
assert.equal(analyzeGraphCapacity(unknown,p,version).status,'INSUFFICIENT_EVIDENCE');
assert.equal(optimizeGraphSchedule(unknown,p,version).searchStatus,'INSUFFICIENT_MODEL');
assert.equal(optimizeGraphSchedule(g,{...p,coverageAttested:false},version).searchStatus,'INSUFFICIENT_MODEL');
report.elapsedMs=performance.now()-start;fs.writeFileSync('native-'+dataset+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify({...report,failures:report.failures.slice(0,5),failureCount:report.failures.length},null,2));
