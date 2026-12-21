/** CapacityGuard: single-service, splittable-flow feasibility over graph worlds.
 * Integer Mbps. No telemetry acquisition, routing protocol simulation or approval.
 * Call with the real graph builder and validator from the trusted backend. */
import type { GraphMaintenanceInput, GraphLink } from './graph';
import { compileGraphWorlds } from './graph.ts';
import { validateInput } from './index.ts';
import { optimizeScheduleWithFeasibility, type ScheduleOptions } from './scheduler.ts';
import type { AnalyzeInput, TopologyScenario } from '../shared/types';

type BuildGraph = (graph: GraphMaintenanceInput) => AnalyzeInput;
type Validate = (input: unknown) => void;
export const CAPACITY_LIMITS = Object.freeze({ maxMbps: 1_000_000_000, links: 96 });
export interface LinkCapacity {
  linkId: string;
  capacityMbps: number | null;
  /** Background demand outside the service being analyzed, plus reserved headroom. */
  reservedMbps: number | null;
  observedAt: string | null;
  lastChangedAt: string | null;
}
export interface CapacityProfile {
  serviceId: string;
  topologyVersion: string;
  asOf: string;
  maxAgeMin: number;
  coverageAttested: boolean;
  demandMbps: number | null;
  demandObservedAt: string | null;
  links: LinkCapacity[];
}
export type CapacityStatus = 'FEASIBLE_IN_MODEL' | 'CAPACITY_SHORTFALL_IN_MODEL' |
  'NO_ROUTE_IN_MODEL' | 'INSUFFICIENT_EVIDENCE';
export interface CapacityInterval {
  startMin: number; endMin: number; activeJobIds: string[];
  status: CapacityStatus;
  survivingPathIds: string[];
  demandMbps: number | null;
  /** Maximum deliverable under the fully supplied model, null if data is missing. */
  maxDeliverableMbps: number | null;
  /** Flow on links with known, current data only. Conditional model lower bound. */
  knownCapacityLowerBoundMbps: number;
  shortfallMbps: number | null;
  missingLinkIds: string[];
  /** Deterministic feasible max-flow example; not predicted utilization. */
  exampleFlows: {linkId:string; from:string; to:string; flowMbps:number; availableMbps:number}[];
  bottleneckLinkIds: string[];
}
export interface CapacityScenarioResult {
  scenarioId: string; intervals: CapacityInterval[];
  noRouteMin:number; shortfallMin:number; insufficientMin:number;
}
export interface CapacityReport {
  reportVersion:'1'; serviceId:string; topologyVersion:string;
  status: 'FEASIBLE_IN_ALL_MODELED_WORLDS' | 'RISK_IN_MODELED_WORLDS' | 'INSUFFICIENT_EVIDENCE';
  coverageComplete:boolean;
  scenarios:CapacityScenarioResult[]; warnings:string[];
}
export class CapacityError extends Error {
  readonly code:'INVALID_INPUT'|'LIMIT_EXCEEDED'|'STALE_INPUT';
  constructor(code:CapacityError['code'],message:string){super(message);this.name='CapacityError';this.code=code;}
}
function check(ok:unknown,message:string):asserts ok{
  if(!ok)throw new CapacityError('INVALID_INPUT',message);
}
function limit(ok:unknown,message:string):asserts ok{
  if(!ok)throw new CapacityError('LIMIT_EXCEEDED',message);
}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const text=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=4096;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const mbps=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=CAPACITY_LIMITS.maxMbps;
function timestamp(x:unknown):number{
  check(typeof x==='string','Expected timestamp.');
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(x);
  check(m,'Timestamp must include UTC offset or Z.');
  const [y,mo,d,h,mi,se]=m.slice(1,7).map(v=>Number(v??0));
  const leap=y%4===0&&(y%100!==0||y%400===0);
  check(mo>=1&&mo<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][mo-1]&&h<=23&&mi<=59&&se<=59,'Invalid timestamp.');
  check(m[7]==='Z'||(Number(m[7].slice(1,3))<=23&&Number(m[7].slice(4,6))<=59),'Invalid UTC offset.');
  const v=Date.parse(x);check(Number.isFinite(v),'Invalid timestamp.');return v;
}
function nullableTime(x:unknown):number|null{return x===null?null:timestamp(x);}
type CapacityData={ residual:Map<string,number|null>; demand:number|null; attested:boolean; };
function profileData(graph:GraphMaintenanceInput,p:CapacityProfile,expectedVersion:string):CapacityData{
  check(obj(p)&&text(expectedVersion)&&text(p.topologyVersion)&&p.serviceId===graph.serviceId,'Invalid capacity service/version.');
  if(p.topologyVersion!==expectedVersion)throw new CapacityError('STALE_INPUT','Capacity profile references another topology version.');
  check(typeof p.coverageAttested==='boolean'&&Number.isSafeInteger(p.maxAgeMin)&&p.maxAgeMin>0&&p.maxAgeMin<=1_000_000,'Invalid capacity policy.');
  const now=timestamp(p.asOf),maxAge=p.maxAgeMin*60_000;
  const fresh=(v:number|null)=>v!==null&&v<=now&&now-v<=maxAge;
  check(p.demandMbps===null||mbps(p.demandMbps),'Invalid demand Mbps.');
  const demandTime=nullableTime(p.demandObservedAt);
  check(demandTime===null||demandTime<=now,'Demand timestamp is in the future.');
  const demand=fresh(demandTime)?p.demandMbps:null;
  check(Array.isArray(p.links),'Missing link capacity records.');
  limit(p.links.length<=CAPACITY_LIMITS.links,'Too many link capacity records.');
  const known=new Set(graph.links.map(l=>l.id)), residual=new Map<string,number|null>();
  for(const r of p.links){
    check(obj(r)&&text(r.linkId)&&known.has(r.linkId)&&!residual.has(r.linkId),'Unknown or duplicate capacity link.');
    check((r.capacityMbps===null||mbps(r.capacityMbps))&&(r.reservedMbps===null||mbps(r.reservedMbps)),'Invalid capacity/reserved Mbps.');
    const observed=nullableTime(r.observedAt),changed=nullableTime(r.lastChangedAt);
    check((observed===null||observed<=now)&&(changed===null||changed<=now),'Link timestamp is in the future.');
    residual.set(r.linkId, r.capacityMbps!==null&&r.reservedMbps!==null&&
      fresh(observed)&&changed!==null&&observed!==null&&observed>=changed?
      Math.max(0,r.capacityMbps-r.reservedMbps):null);
  }
  return {residual,demand,attested:p.coverageAttested};
}
type Arc={linkId:string;from:string;to:string};
type Path={id:string;resources:string[];arcs:Arc[]};
function compilePaths(scenario:TopologyScenario,graph:GraphMaintenanceInput):Path[]{
  const links=new Map(graph.links.map(l=>[l.id,l]));
  return scenario.paths.map(p=>{
    check(p.id.startsWith('route:'),'CapacityGuard requires graph-derived paths.');
    const encoded=p.id.slice(6).split('>');
    check(encoded.length>0&&encoded.length<graph.nodes.length,'Invalid route length.');
    let current=graph.sourceNodeId;
    const seen=new Set([current]),arcs:Arc[]=[];
    for(const part of encoded){
      let id:string;
      try{id=decodeURIComponent(part);}catch{throw new CapacityError('INVALID_INPUT','Invalid encoded route ID.');}
      const l:GraphLink|undefined=links.get(id);
      check(l,'Route references an unknown link.');
      const next=l.from===current?l.to:l.direction==='BIDIRECTIONAL'&&l.to===current?l.from:null;
      check(next!==null&&!seen.has(next)&&p.resourceIds.includes('link:'+id),'Invalid route orientation or resource identity.');
      arcs.push({linkId:id,from:current,to:next});seen.add(next);current=next;
    }
    check(current===graph.targetNodeId,'Route does not reach target.');
    return {id:p.id,resources:p.resourceIds,arcs};
  }).sort((a,b)=>cmp(a.id,b.id));
}
type Edge={to:number;reverse:number;residual:number;initial:number;arc:Arc|null};
function flow(arcs:Arc[],residual:Map<string,number|null>,source:string,target:string):{
  total:number;flows:CapacityInterval['exampleFlows'];cut:string[];
}{
  const names=[...new Set([source,target,...arcs.flatMap(a=>[a.from,a.to])])].sort(cmp);
  const index=new Map(names.map((n,i)=>[n,i])), edges:Edge[][]=names.map(()=>[]);
  for(const arc of arcs){
    const c=residual.get(arc.linkId);
    if(c===null||c===undefined)continue;
    const u=index.get(arc.from)!,v=index.get(arc.to)!;
    const initial=c;
    const forward:Edge={to:v,reverse:edges[v].length,residual:initial,initial,arc};
    const reverse:Edge={to:u,reverse:edges[u].length,residual:0,initial:0,arc:null};
    edges[u].push(forward);edges[v].push(reverse);
  }
  const s=index.get(source)!,t=index.get(target)!;
  let total=0;
  let reachable:boolean[]=[];
  // Edmonds-Karp: BFS shortest augmenting path in residual graph.
  while(true){
    const parent:Array<{u:number;e:number}|null>=names.map(()=>null);
    reachable=names.map(()=>false);reachable[s]=true;
    const queue=[s];
    for(let h=0;h<queue.length&&!reachable[t];h++){
      const u=queue[h];
      for(let e=0;e<edges[u].length;e++){
        const f=edges[u][e];
        if(f.residual>0&&!reachable[f.to]){
          reachable[f.to]=true;parent[f.to]={u,e};queue.push(f.to);
        }
      }
    }
    if(!reachable[t])break;
    let amount=Number.MAX_SAFE_INTEGER;
    for(let v=t;v!==s;){const p=parent[v]!;amount=Math.min(amount,edges[p.u][p.e].residual);v=p.u;}
    for(let v=t;v!==s;){
      const p=parent[v]!,f=edges[p.u][p.e];f.residual-=amount;edges[v][f.reverse].residual+=amount;v=p.u;
    }
    total+=amount;
  }
  // Opposing flow on a bidirectional physical link can be canceled without
  // changing the single-commodity flow balance. Report net usage of the pool.
  const net=new Map<string,{arc:Arc;amount:number;available:number}>();
  for(const list of edges)for(const e of list){
    if(!e.arc)continue;
    const a=e.arc, amount=e.initial-e.residual;
    const prior=net.get(a.linkId);
    if(!prior)net.set(a.linkId,{arc:a,amount,available:e.initial});
    else {check(prior.arc.from===a.to&&prior.arc.to===a.from,'Duplicate link orientation.');
      prior.amount-=amount;}
  }
  const flows:CapacityInterval['exampleFlows']=[];
  for(const [linkId,n] of net)flows.push({linkId,from:n.amount<0?n.arc.to:n.arc.from,
    to:n.amount<0?n.arc.from:n.arc.to,flowMbps:Math.abs(n.amount),availableMbps:n.available});
  flows.sort((a,b)=>cmp(a.linkId,b.linkId));
  const cut=[...new Set(arcs.filter(a=>residual.get(a.linkId)!=null&&reachable[index.get(a.from)!]&&!reachable[index.get(a.to)!]).map(a=>a.linkId))].sort(cmp);
  return {total,flows,cut};
}
/** Exact maximum splittable single-commodity flow per graph scenario/time slice.
 * A feasible maximum is an existence result, not a guarantee of actual routing.
 * Uses authoritative topology version from the backend, not client assertions. */
export function analyzeCapacity(graph:GraphMaintenanceInput,profile:CapacityProfile,expectedTopologyVersion:string,
  buildGraph:BuildGraph,validate:Validate):CapacityReport{
  const input=buildGraph(graph);validate(input);
  const data=profileData(graph,profile,expectedTopologyVersion);
  const bounds=[...new Set([0,input.horizonMin,...input.jobs.flatMap(j=>[j.startMin,j.startMin+j.durationMin])])].sort((a,b)=>a-b);
  const warnings=[
    'Single-service splittable-flow feasibility only; actual routing, congestion, QoS, failover convergence and node capacity are not simulated.',
    'Each physical link is counted once per direction; opposing flows are canceled. Reserved load must exclude the analyzed service and cover the whole horizon.',
    'Capacity feasibility is additional to connectivity analysis and is not automatic maintenance approval.',
  ];
  const {unmapped}=compileGraphWorlds(graph);
  const topologyComplete=input.coverageComplete&&unmapped.length===0;
  if(unmapped.length)warnings.push('Some maintenance resource IDs are not mapped to any modeled service route: '+unmapped.join(', '));
  if(!topologyComplete||!data.attested)warnings.push('Topology/capacity coverage is not fully attested.');
  const scenarios:CapacityScenarioResult[]=input.scenarios.map(s=>{
    const paths=compilePaths(s,graph);
    const intervals:CapacityInterval[]=[];
    let noRouteMin=0,shortfallMin=0,insufficientMin=0;
    for(let i=0;i<bounds.length-1;i++){
      const startMin=bounds[i],endMin=bounds[i+1];
      const active=input.jobs.filter(j=>j.startMin<=startMin&&j.startMin+j.durationMin>startMin);
      const failed=new Set(active.flatMap(j=>j.affectedResourceIds));
      const surviving=paths.filter(p=>!p.resources.some(r=>failed.has(r)));
      const available=new Map<string,Arc>();
      for(const p of surviving)for(const a of p.arcs)available.set(JSON.stringify([a.linkId,a.from,a.to]),a);
      const arcs=[...available.values()].sort((a,b)=>cmp(a.linkId,b.linkId)||cmp(a.from,b.from)||cmp(a.to,b.to));
      const missing=[...new Set(arcs.filter(a=>data.residual.get(a.linkId)==null).map(a=>a.linkId))].sort(cmp);
      const f=flow(arcs,data.residual,graph.sourceNodeId,graph.targetNodeId);
      const maxDeliverableMbps=missing.length===0?f.total:null;
      const shortfallMbps=data.demand!==null&&maxDeliverableMbps!==null?Math.max(0,data.demand-maxDeliverableMbps):null;
      const complete=topologyComplete&&data.attested&&missing.length===0&&data.demand!==null;
      let status:CapacityStatus;
      if(surviving.length===0)status='NO_ROUTE_IN_MODEL';
      else if(!complete)status='INSUFFICIENT_EVIDENCE';
      else if(shortfallMbps!==null&&shortfallMbps>0)status='CAPACITY_SHORTFALL_IN_MODEL';
      else status='FEASIBLE_IN_MODEL';
      const duration=endMin-startMin;
      if(status==='NO_ROUTE_IN_MODEL')noRouteMin+=duration;
      if(status==='CAPACITY_SHORTFALL_IN_MODEL')shortfallMin+=duration;
      if(status==='INSUFFICIENT_EVIDENCE')insufficientMin+=duration;
      intervals.push({startMin,endMin,activeJobIds:active.map(j=>j.id).sort(cmp),status,
        survivingPathIds:surviving.map(p=>p.id),demandMbps:data.demand,maxDeliverableMbps,
        knownCapacityLowerBoundMbps:f.total,shortfallMbps,missingLinkIds:missing,exampleFlows:f.flows,
        bottleneckLinkIds:missing.length===0?f.cut:[]});
    }
    return {scenarioId:s.id,intervals,noRouteMin,shortfallMin,insufficientMin};
  });
  const all=scenarios.flatMap(s=>s.intervals);
  const coverageComplete=topologyComplete&&data.attested&&data.demand!==null&&all.every(i=>i.missingLinkIds.length===0);
  const risk=all.some(i=>i.status==='NO_ROUTE_IN_MODEL'||i.status==='CAPACITY_SHORTFALL_IN_MODEL');
  if(!coverageComplete)warnings.push('Missing/stale or incomplete evidence: capacity safety cannot be established.');
  return {reportVersion:'1',serviceId:input.serviceId,topologyVersion:expectedTopologyVersion,
    status:!coverageComplete?'INSUFFICIENT_EVIDENCE':risk?'RISK_IN_MODELED_WORLDS':'FEASIBLE_IN_ALL_MODELED_WORLDS',
    coverageComplete,scenarios,warnings};
}

/** Exact graph-native single-service connectivity and capacity, without path enumeration. */
export function analyzeGraphCapacity(graph:GraphMaintenanceInput,profile:CapacityProfile,expectedVersion:string) {
  // Validate common contract fields without inventing v1 route arrays.
  validateInput({...graph,coverageComplete:false,scenarios:[]});
  const compiled=compileGraphWorlds(graph);
  const data=profileData(graph,profile,expectedVersion);
  const bounds=[...new Set([0,graph.horizonMin,...graph.jobs.flatMap(j=>[j.startMin,j.startMin+j.durationMin])])].sort((a,b)=>a-b);
  function arcsFor(world:typeof compiled.worlds[number],failed:Set<string>):Arc[]{
    const alive=new Set(world.nodes.filter(n=>!n.resourceIds.some(r=>failed.has(r))).map(n=>n.id));
    return world.links.filter(l=>alive.has(l.from)&&alive.has(l.to)&&!l.resourceIds.some(r=>failed.has(r))).flatMap(l=>
      l.direction==='BIDIRECTIONAL'?[{linkId:l.id,from:l.from,to:l.to},{linkId:l.id,from:l.to,to:l.from}]:
      [{linkId:l.id,from:l.from,to:l.to}]);
  }
  function connected(arcs:Arc[]):boolean{
    const seen=new Set([graph.sourceNodeId]),queue=[graph.sourceNodeId];
    for(let i=0;i<queue.length;i++)for(const a of arcs)if(a.from===queue[i]&&!seen.has(a.to)){seen.add(a.to);queue.push(a.to);}
    return seen.has(graph.targetNodeId);
  }
  const scenarios=compiled.worlds.map(world=>{
    const evaluate=(jobs:GraphMaintenanceInput['jobs'])=>{
      const arcs=arcsFor(world,new Set(jobs.flatMap(j=>j.affectedResourceIds)));
      const route=connected(arcs);
      const missing=[...new Set(arcs.filter(a=>data.residual.get(a.linkId)==null).map(a=>a.linkId))].sort(cmp);
      const f=flow(arcs,data.residual,graph.sourceNodeId,graph.targetNodeId);
      const complete=compiled.coverageComplete&&data.attested&&data.demand!==null&&missing.length===0;
      const status:CapacityStatus=!route?'NO_ROUTE_IN_MODEL':!complete?'INSUFFICIENT_EVIDENCE':
        f.total<data.demand!?'CAPACITY_SHORTFALL_IN_MODEL':'FEASIBLE_IN_MODEL';
      return {status,route,complete,maxDeliverableMbps:missing.length?null:f.total,knownCapacityLowerBoundMbps:f.total,
        missingLinkIds:missing,bottleneckLinkIds:missing.length?[]:f.cut};
    };
    const baseline=evaluate([]);
    const intervals=bounds.slice(0,-1).map((startMin,i)=>{
      const active=graph.jobs.filter(j=>j.startMin<=startMin&&j.startMin+j.durationMin>startMin).sort((a,b)=>cmp(a.id,b.id));
      const result=evaluate(active);
      let witnessJobIds:string[]=[];
      if(!result.route&&baseline.route){
        // At most 8 concurrent jobs (validated). Minimum-cardinality exact witness.
        outer:for(let count=1;count<=active.length;count++)for(let mask=1;mask<1<<active.length;mask++){
          const subset=active.filter((_,k)=>Boolean(mask&(1<<k)));
          if(subset.length!==count)continue;
          if(!connected(arcsFor(world,new Set(subset.flatMap(j=>j.affectedResourceIds))))){
            witnessJobIds=subset.map(j=>j.id);break outer;
          }
        }
      }
      return {startMin,endMin:bounds[i+1],activeJobIds:active.map(j=>j.id),witnessJobIds,...result};
    });
    return {scenarioId:world.id,baseline,intervals,
      outageMin:intervals.reduce((sum,i)=>sum+(!i.route?i.endMin-i.startMin:0),0),
      shortfallMin:intervals.reduce((sum,i)=>sum+(i.status==='CAPACITY_SHORTFALL_IN_MODEL'?i.endMin-i.startMin:0),0)};
  });
  const coverageComplete=compiled.coverageComplete&&scenarios.every(s=>s.baseline.complete&&s.intervals.every(i=>i.complete));
  const status=!coverageComplete?'INSUFFICIENT_EVIDENCE':scenarios.every(s=>s.intervals.every(i=>i.status==='FEASIBLE_IN_MODEL'))?
    'FEASIBLE_IN_ALL_MODELED_WORLDS':'RISK_IN_MODELED_WORLDS';
  return {status,coverageComplete,scenarios,unmappedJobResourceIds:compiled.unmapped,
    baselineFeasible:coverageComplete&&scenarios.every(s=>s.baseline.status==='FEASIBLE_IN_MODEL'),
    disclaimer:'Single-service model only; not live routing, simultaneous demand feasibility or maintenance approval.'};
}

/** Search connectivity AND capacity feasibility; no plan for baseline shortfall or missing evidence. */
export function optimizeGraphSchedule(graph:GraphMaintenanceInput,profile:CapacityProfile,expectedVersion:string,options?:ScheduleOptions){
  const initial=analyzeGraphCapacity(graph,profile,expectedVersion);
  const context={...graph,coverageComplete:initial.coverageComplete,scenarios:initial.scenarios.map(s=>({id:s.scenarioId}))};
  return optimizeScheduleWithFeasibility(context,proposal=>
    analyzeGraphCapacity(proposal,profile,expectedVersion).status==='FEASIBLE_IN_ALL_MODELED_WORLDS',
    options,initial.baselineFeasible?undefined:initial.coverageComplete?'BASELINE_INFEASIBLE':'INSUFFICIENT_MODEL');
}
