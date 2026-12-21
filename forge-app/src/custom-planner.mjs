// Local single-service what-if editor. No Forge calls or external data.
import {analyzeGraphCapacity,optimizeGraphSchedule} from './engine/capacity.ts';
export const EDITOR_LIMITS={nodes:32,links:96,jobs:24,concurrent:8,horizon:1440};
// Illustrative US labor-based waiting cost, not an observed customer cost.
export const DELAY_COST_MODEL=Object.freeze({currency:'USD',staff:4,hourlyLoadedCost:75,ratePerMinute:5});
const validCost=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000000&&Math.abs(v*100-Math.round(v*100))<1e-6;
const stamp='2026-01-01T00:00:00Z';
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function check(ok,code){if(!ok)throw Error(code);}
export function preset(kind='overlap'){
 const nodes=[['s','Core Istanbul'],['a','Router A'],['b','Router B'],['c','Router C'],['t','Data Center']].map(([id,name])=>({id,name,type:id==='t'?'server':'router'}));
 const links=['a','b','c'].flatMap(n=>[{id:'s-'+n,from:'s',to:n,capacity:10000,group:n==='b'?'':'duct-ac'},{id:n+'-t',from:n,to:'t',capacity:10000,group:''}]);
 const jobs=[['a',0],['b',30],['c',45]].map(([id,start],i)=>({id:'J'+(101+i),name:'',resource:'link:s-'+id,start,duration:60,delay:90,cost:DELAY_COST_MODEL.ratePerMinute}));
 // The first job explicitly targets the shared duct; the third targets its link.
 jobs[0].resource='group:duct-ac';
 return {nodes,links,jobs,source:'s',target:'t',demand:kind==='capacity'?15000:7000,horizon:240,cutoff:kind==='window'?105:240,step:15};
}
export function resources(s){
 const name=id=>s.nodes.find(n=>n.id===id)?.name??id;
 return [...s.nodes.map(n=>['node:'+n.id,n.name]),...s.links.map(l=>['link:'+l.id,name(l.from)+' ↔ '+name(l.to)]),...[...new Set(s.links.map(l=>l.group.trim()).filter(Boolean))].map(g=>['group:'+g,g])];
}
export function evaluate(s){
 check(int(s.horizon,15,1440)&&int(s.cutoff,1,s.horizon)&&int(s.step,1,s.horizon),'WINDOW');
 check(int(s.demand,1,1000000),'DEMAND');
 check(s.nodes.length>=2&&s.nodes.length<=32&&s.links.length<=96&&s.jobs.length<=24,'LIMIT');
 check(s.nodes.every(n=>n.name.trim()&&n.name.length<=80),'NODE_NAME');
 check(s.source!==s.target&&[s.source,s.target].every(id=>s.nodes.some(n=>n.id===id)),'ENDPOINT');
 check(s.links.every(l=>l.from!==l.to&&s.nodes.some(n=>n.id===l.from)&&s.nodes.some(n=>n.id===l.to)&&int(l.capacity,1,1000000)&&l.group.trim().length<=60),'LINK');
 const known=new Set(resources(s).map(r=>r[0]));
 check(s.jobs.every(j=>known.has(j.resource)&&int(j.start,0,s.horizon-1)&&int(j.duration,1,s.horizon-j.start)&&int(j.delay,0,1440)&&validCost(j.cost)),'JOB');
 check(s.jobs.every(j=>s.jobs.filter(k=>k.start<=j.start&&k.start+k.duration>j.start).length<=8),'CONCURRENT');
 const graph={contractVersion:'1',serviceId:'CUSTOM-SERVICE',horizonStart:stamp,horizonMin:s.horizon,stepMin:s.step,currency:DELAY_COST_MODEL.currency,sourceNodeId:s.source,targetNodeId:s.target,hypothesisCoverageComplete:true,hypotheses:[],evidence:[],nodes:s.nodes.map(n=>({id:n.id,name:n.name})),links:s.links.map(l=>({id:l.id,from:l.from,to:l.to,direction:'BIDIRECTIONAL',resourceIds:l.group.trim()?['group:'+l.group.trim()]:[]})),jobs:s.jobs.map(j=>({id:j.id,issueKey:'SIM-'+j.id,startMin:j.start,durationMin:j.duration,maxDelayMin:Math.min(j.delay,Math.max(0,s.cutoff-j.start-j.duration)),delayCostPerMin:j.cost,sourceVersion:'custom',affectedResourceIds:[j.resource]}))};
 const profile={serviceId:graph.serviceId,topologyVersion:'custom',asOf:stamp,maxAgeMin:60,coverageAttested:true,demandMbps:s.demand,demandObservedAt:stamp,links:s.links.map(l=>({linkId:l.id,capacityMbps:l.capacity,reservedMbps:0,observedAt:stamp,lastChangedAt:stamp}))};
 return {graph,profile,report:analyzeGraphCapacity(graph,profile,'custom'),outside:s.jobs.some(j=>j.start+j.duration>s.cutoff)};
}
export function optimize(model){
 if(model.outside)return {search:{searchStatus:'WINDOW_CONSTRAINT_VIOLATION',candidatesChecked:0},proposed:null};
 const search=optimizeGraphSchedule(model.graph,model.profile,'custom',{maxMovedJobs:2,maxCandidates:600});
 if(!search.plan?.modelVerified)return {search,proposed:null};
 const moves=new Map(search.plan.moves.map(m=>[m.jobId,m.newStartMin]));
 const graph={...model.graph,jobs:model.graph.jobs.map(j=>({...j,startMin:moves.get(j.id)??j.startMin}))};
 const report=analyzeGraphCapacity(graph,model.profile,'custom');
 check(report.status==='FEASIBLE_IN_ALL_MODELED_WORLDS','RECHECK');
 return {search,proposed:{graph,report}};
}
export function removeElement(s,kind,id){
 const nodes=kind==='nodes'?s.nodes.filter(n=>n.id!==id):s.nodes;
 const links=s.links.filter(l=>!(kind==='links'&&l.id===id)&&nodes.some(n=>n.id===l.from)&&nodes.some(n=>n.id===l.to));
 const next={...s,nodes,links,source:nodes.some(n=>n.id===s.source)?s.source:nodes[0]?.id??'',target:nodes.some(n=>n.id===s.target)?s.target:nodes.at(-1)?.id??''};
 const known=new Set(resources(next).map(r=>r[0]));
 return {...next,jobs:s.jobs.filter(j=>!(kind==='jobs'&&j.id===id)&&known.has(j.resource))};
}
export function minuteState(s,model,minute){
 const interval=model.report.scenarios[0].intervals.find(i=>i.startMin<=minute&&minute<i.endMin);
 const active=model.graph.jobs.filter(j=>interval.activeJobIds.includes(j.id));
 const failed=new Set(active.flatMap(j=>j.affectedResourceIds));
 const nodes=new Set(s.nodes.filter(n=>failed.has('node:'+n.id)).map(n=>n.id));
 const links=new Set(s.links.filter(l=>failed.has('link:'+l.id)||failed.has('group:'+l.group.trim())||nodes.has(l.from)||nodes.has(l.to)).map(l=>l.id));
 return {interval,active,nodes,links};
}


// Financial exposure is a separate user assumption; it never changes feasibility.
export const DEFAULT_OUTAGE_COST_USD=5000;
export function economicImpact(model,optimization,rate){
 if(!model?.report?.coverageComplete||!validCost(rate))return null;
 const current=model.report.scenarios[0].outageMin*rate;
 const verified=optimization?.proposed?.report?.status==='FEASIBLE_IN_ALL_MODELED_WORLDS'&&optimization?.search?.plan?.modelVerified;
 if(!verified)return {current,after:null,delay:null,gross:null,net:null};
 const after=optimization.proposed.report.scenarios[0].outageMin*rate,delay=optimization.search.plan.totalDelayCost;
 return {current,after,delay,gross:current-after,net:delay==null?null:current-after-delay};
}

// Display only: place source and destination at opposite ends; intermediate
// devices are layered by topological distance. Links remain unchanged.
export function networkLayout(s){
 const adj=new Map(s.nodes.map(n=>[n.id,[]]));
 for(const l of s.links){adj.get(l.from)?.push(l.to);adj.get(l.to)?.push(l.from);}
 const dist=new Map([[s.source,0]]),q=[s.source];
 for(let i=0;i<q.length;i++)for(const n of adj.get(q[i])??[]){if(n===s.target||dist.has(n))continue;dist.set(n,dist.get(q[i])+1);q.push(n);}
 const middle=s.nodes.filter(n=>n.id!==s.source&&n.id!==s.target);
 const maxLayer=Math.max(1,...middle.map(n=>dist.get(n.id)??1));
 const groups=new Map();
 for(const n of middle){const k=dist.get(n.id)??maxLayer; if(!groups.has(k))groups.set(k,[]);groups.get(k).push(n);}
 const layers=[...groups.keys()].sort((a,b)=>a-b);
 const width=Math.max(640,(layers.length+1)*190+150);
 const height=Math.max(280,...[...groups.values()].map(g=>g.length*84+40));
 const positions=new Map([[s.source,[75,height/2]],[s.target,[width-75,height/2]]]);
 layers.forEach((k,i)=>{const g=groups.get(k);g.forEach((n,j)=>positions.set(n.id,[75+(i+1)*(width-150)/(layers.length+1),height/2+(j-(g.length-1)/2)*84]));});
 return {positions,width,height};
}
