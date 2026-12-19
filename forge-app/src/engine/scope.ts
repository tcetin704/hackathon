/** Exact service route pruning for the bounded V2 graph builder.
 * No discovery, approximation, or inventory completeness inference. */
import type { GraphMaintenanceInput, GraphNode, GraphLink, EvidenceHypothesis, PhysicalAlternative } from './graph';
export const SCOPE_LIMITS=Object.freeze({inputNodes:5000,inputLinks:10000,outputNodes:32,outputLinks:96});
export class ScopeError extends Error {
  readonly code:'INVALID_INPUT'|'LIMIT_EXCEEDED';
  constructor(code:ScopeError['code'],message:string){super(message);this.name='ScopeError';this.code=code;}
}
function check(ok:unknown,message:string):asserts ok{
  if(!ok)throw new ScopeError('INVALID_INPUT',message);
}
function limit(ok:unknown,message:string):asserts ok{
  if(!ok)throw new ScopeError('LIMIT_EXCEEDED',message);
}
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const id=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=80;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
function resourceList(x:unknown):string[]{
  check(Array.isArray(x),'Resource list missing.');
  limit(x.length<=128,'Resource count exceeded.');
  check(Array.from(x).every(id)&&new Set(x).size===x.length,'Invalid or duplicate resource ID.');
  return [...x];
}
function reach(start:string,adj:Map<string,string[]>):Set<string>{
  const seen=new Set([start]),queue=[start];
  for(let i=0;i<queue.length;i++)for(const n of adj.get(queue[i])??[]){
    if(!seen.has(n)){seen.add(n);queue.push(n);}
  }
  return seen;
}
export interface ScopeReport {
  originalNodes:number;originalLinks:number;retainedNodes:number;retainedLinks:number;
  removedNodeIds:string[];removedLinkIds:string[];
  /** Unknown resources either absent or not represented by any full-graph element or hypothesis. */
  unmappedJobResourceIds:string[];
  fitsGraphSizeLimits:boolean;
  hypothesisCoverageComplete:boolean;
}
export interface ScopedGraph {graph:GraphMaintenanceInput;report:ScopeReport}
export function scopeServiceGraph(input:GraphMaintenanceInput):ScopedGraph{
  check(obj(input)&&Array.isArray(input.nodes)&&Array.isArray(input.links)&&
    Array.isArray(input.evidence)&&Array.isArray(input.hypotheses)&&Array.isArray(input.jobs)&&
    typeof input.hypothesisCoverageComplete==='boolean','Invalid graph input.');
  limit(input.nodes.length<=SCOPE_LIMITS.inputNodes&&input.links.length<=SCOPE_LIMITS.inputLinks,'Full inventory bounds exceeded.');
  limit(input.evidence.length<=128&&input.hypotheses.length<=32&&input.jobs.length<=24,'Graph metadata bounds exceeded.');
  const nodes=new Map<string,GraphNode>(),links=new Map<string,GraphLink>();
  const knownResources=new Set<string>();
  for(const n of input.nodes){
    check(obj(n)&&id(n.id)&&id(n.name)&&!nodes.has(n.id),'Invalid or duplicate node.');
    const resourceIds=n.resourceIds===undefined?[]:resourceList(n.resourceIds);
    nodes.set(n.id,{id:n.id,name:n.name,resourceIds});
    knownResources.add('node:'+n.id);for(const r of resourceIds)knownResources.add(r);
  }
  for(const l of input.links){
    check(obj(l)&&id(l.id)&&!links.has(l.id)&&id(l.from)&&id(l.to)&&
      nodes.has(l.from)&&nodes.has(l.to)&&l.from!==l.to&&
      (l.direction==='DIRECTED'||l.direction==='BIDIRECTIONAL'),'Invalid or duplicate graph link.');
    const resourceIds=l.resourceIds===undefined?[]:resourceList(l.resourceIds);
    links.set(l.id,{id:l.id,from:l.from,to:l.to,direction:l.direction,resourceIds});
    knownResources.add('link:'+l.id);for(const r of resourceIds)knownResources.add(r);
  }
  check(id(input.sourceNodeId)&&id(input.targetNodeId)&&nodes.has(input.sourceNodeId)&&
    nodes.has(input.targetNodeId)&&input.sourceNodeId!==input.targetNodeId,'Unknown or identical service endpoints.');
  const evidenceIds=new Set<string>();
  for(const e of input.evidence){
    check(obj(e)&&id(e.id)&&!evidenceIds.has(e.id),'Invalid or duplicate evidence ID.');evidenceIds.add(e.id);
  }
  const seenHypotheses=new Set<string>();
  // Validate every alternative before pruning, including references on omitted
  // elements. Conservatively reject divergent overrides across independent
  // hypotheses even if an inactive historical answer would avoid the conflict.
  const overrideOwners=new Map<string,Map<string,Set<string>>>();
  function validateAlternative(a:PhysicalAlternative,hid:string):void{
    check(obj(a),'Invalid physical alternative.');
    for(const [kind,raw,known] of [
      ['link',a.linkResourceOverrides,links] as const,
      ['node',a.nodeResourceOverrides,nodes] as const
    ]){
      if(raw===undefined)continue;
      check(obj(raw),'Invalid physical override map.');
      limit(Object.keys(raw).length<=(kind==='link'?SCOPE_LIMITS.inputLinks:SCOPE_LIMITS.inputNodes),'Too many overrides.');
      for(const [key,v] of Object.entries(raw)){
        check(known.has(key),'Override references an unknown graph element.');
        const res=resourceList(v);
        for(const r of res)knownResources.add(r);
        const signature=JSON.stringify([...res].sort(cmp)),element=kind+':'+key;
        let owners=overrideOwners.get(element);
        if(!owners){owners=new Map();overrideOwners.set(element,owners);}
        for(const [owner,values] of owners)if(owner!==hid)
          check(values.size===1&&values.has(signature),'Conflicting overrides across independent hypotheses.');
        let own=owners.get(hid);if(!own){own=new Set();owners.set(hid,own);}own.add(signature);
      }
    }
    if(a.disabledLinkIds!==undefined)for(const l of resourceList(a.disabledLinkIds))
      check(links.has(l),'Unknown disabled link.');
  }
  for(const h of input.hypotheses){
    check(obj(h)&&id(h.evidenceId)&&evidenceIds.has(h.evidenceId)&&!seenHypotheses.has(h.evidenceId),'Invalid hypothesis evidence reference.');
    check(h.resolvedAnswer===undefined||h.resolvedAnswer==='yes'||h.resolvedAnswer==='no','Invalid resolved answer.');
    seenHypotheses.add(h.evidenceId);
    validateAlternative(h.yes,h.evidenceId);validateAlternative(h.no,h.evidenceId);
  }
  const unmapped=new Set<string>();
  for(const j of input.jobs){
    check(obj(j)&&Array.isArray(j.affectedResourceIds),'Invalid maintenance resource list.');
    limit(j.affectedResourceIds.length<=128,'Too many maintenance resources.');
    check(Array.from(j.affectedResourceIds).every(r=>typeof r==='string'&&r.trim().length>0&&r.length<=4096)&&
      new Set(j.affectedResourceIds).size===j.affectedResourceIds.length,'Invalid maintenance resource IDs.');
    for(const r of j.affectedResourceIds)if(!knownResources.has(r))unmapped.add(r);
  }
  const source=input.sourceNodeId,target=input.targetNodeId;
  const forward=new Map<string,string[]>(),backward=new Map<string,string[]>();
  for(const n of nodes.keys()){forward.set(n,[]);backward.set(n,[]);}
  const arc=(a:string,b:string)=>{forward.get(a)!.push(b);backward.get(b)!.push(a);};
  for(const l of links.values()){
    arc(l.from,l.to);if(l.direction==='BIDIRECTIONAL')arc(l.to,l.from);
  }
  const reachable=reach(source,forward),canReach=reach(target,backward);
  check(reachable.has(target),'No baseline route in full graph.');
  // All possible worlds only remove links or change resource dependencies.
  // Every simple route in every world must lie in this base graph corridor.
  const keptNodes=new Set([...nodes.keys()].filter(n=>reachable.has(n)&&canReach.has(n)));
  const keptLinks=new Map([...links].filter(([,l])=>keptNodes.has(l.from)&&keptNodes.has(l.to)));
  // A nonterminal with at most one distinct undirected neighbor cannot occur
  // on a simple source-to-target path. Strip recursively in O(V+E).
  // Parallel links to the same neighbor do not create a second neighbor.
  const neighbors=new Map([...keptNodes].map(n=>[n,new Set<string>()]));
  const incident=new Map([...keptNodes].map(n=>[n,new Set<string>()]));
  for(const l of keptLinks.values()){
    neighbors.get(l.from)!.add(l.to);neighbors.get(l.to)!.add(l.from);
    incident.get(l.from)!.add(l.id);incident.get(l.to)!.add(l.id);
  }
  const queue=[...keptNodes].filter(n=>n!==source&&n!==target&&neighbors.get(n)!.size<=1);
  for(let i=0;i<queue.length;i++){
    const n=queue[i];
    if(!keptNodes.has(n)||n===source||n===target||neighbors.get(n)!.size>1)continue;
    keptNodes.delete(n);
    for(const k of incident.get(n)!){
      const l=keptLinks.get(k);if(!l)continue;
      const other=l.from===n?l.to:l.from;
      keptLinks.delete(k);incident.get(other)!.delete(k);
    }
    for(const other of neighbors.get(n)!){
      neighbors.get(other)!.delete(n);
      if(other!==source&&other!==target&&neighbors.get(other)!.size<=1)queue.push(other);
    }
    incident.get(n)!.clear();neighbors.get(n)!.clear();
  }
  const filterAlternative=(a:PhysicalAlternative):PhysicalAlternative=>{
    const result:PhysicalAlternative={};
    if(a.linkResourceOverrides!==undefined)result.linkResourceOverrides=Object.fromEntries(
      Object.entries(a.linkResourceOverrides).filter(([k])=>keptLinks.has(k)).map(([k,v])=>[k,[...v]]));
    if(a.nodeResourceOverrides!==undefined)result.nodeResourceOverrides=Object.fromEntries(
      Object.entries(a.nodeResourceOverrides).filter(([k])=>keptNodes.has(k)).map(([k,v])=>[k,[...v]]));
    if(a.disabledLinkIds!==undefined)result.disabledLinkIds=a.disabledLinkIds.filter(k=>keptLinks.has(k));
    return result;
  };
  const hypotheses:EvidenceHypothesis[]=input.hypotheses.map(h=>({...h,yes:filterAlternative(h.yes),no:filterAlternative(h.no)}));
  const scopedNodes=[...nodes.values()].filter(n=>keptNodes.has(n.id)).sort((a,b)=>cmp(a.id,b.id));
  const scopedLinks=[...keptLinks.values()].sort((a,b)=>cmp(a.id,b.id));
  const coverage=input.hypothesisCoverageComplete&&unmapped.size===0;
  return {graph:{...input,nodes:scopedNodes,links:scopedLinks,hypotheses,hypothesisCoverageComplete:coverage},
    report:{originalNodes:nodes.size,originalLinks:links.size,retainedNodes:scopedNodes.length,retainedLinks:scopedLinks.length,
      removedNodeIds:[...nodes.keys()].filter(n=>!keptNodes.has(n)).sort(cmp),
      removedLinkIds:[...links.keys()].filter(l=>!keptLinks.has(l)).sort(cmp),
      unmappedJobResourceIds:[...unmapped].sort(cmp),hypothesisCoverageComplete:coverage,
      fitsGraphSizeLimits:scopedNodes.length<=SCOPE_LIMITS.outputNodes&&scopedLinks.length<=SCOPE_LIMITS.outputLinks}};
}
