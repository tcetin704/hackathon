import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyzeCapacity,CapacityError} from '../capacity.ts';
import {buildGraphAnalysisInput} from '../graph.ts';
import {validateInput,analyzeMaintenance} from '../index.ts';

const stamp='2026-12-19T12:00:00Z',version='snapshot-1';
const node=id=>({id,name:id});
const link=(id,from,to,direction='BIDIRECTIONAL',resourceIds=[])=>({id,from,to,direction,resourceIds});
const job=(id,resource,startMin=30,durationMin=30)=>({id,issueKey:'CHG-'+id,startMin,durationMin,affectedResourceIds:[resource],maxDelayMin:30,sourceVersion:'1'});
const graph=(links,jobs=[],nodes=['S','T'])=>({contractVersion:'1',serviceId:'SVC-001',currency:'TRY',
  horizonStart:'2026-12-20T01:00:00Z',horizonMin:120,stepMin:15,sourceNodeId:'S',targetNodeId:'T',
  nodes:nodes.map(node),links,hypothesisCoverageComplete:true,hypotheses:[],evidence:[],jobs});
const record=(linkId,capacityMbps=10000,reservedMbps=0)=>({linkId,capacityMbps,reservedMbps,
 observedAt:stamp,lastChangedAt:'2026-12-19T11:00:00Z'});
const profile=(g,demandMbps=7000,records=g.links.map(l=>record(l.id)))=>({serviceId:g.serviceId,
 topologyVersion:version,asOf:'2026-12-19T12:10:00Z',maxAgeMin:60,coverageAttested:true,
 demandMbps,demandObservedAt:stamp,links:records});
const calc=(g,p=profile(g),v=version)=>analyzeCapacity(g,p,v,buildGraphAnalysisInput,validateInput);
const slices=r=>r.scenarios[0].intervals;
const parallel=()=>graph([link('primary','S','T'),link('backup','S','T')],[job('J1','link:primary')]);
const pparallel=g=>profile(g,7000,[record('primary'),record('backup',10000,4000)]);

test('live route but insufficient backup capacity; distinct from route outage',()=>{
 const g=parallel(),r=calc(g,pparallel(g)),s=slices(r);
 assert.equal(analyzeMaintenance(buildGraphAnalysisInput(g)).status,'SAFE_IN_MODEL');
 assert.deepEqual(s.map(i=>i.maxDeliverableMbps),[16000,6000,16000]);
 assert.deepEqual(s.map(i=>i.status),['FEASIBLE_IN_MODEL','CAPACITY_SHORTFALL_IN_MODEL','FEASIBLE_IN_MODEL']);
 assert.equal(s[1].shortfallMbps,1000);assert.equal(r.scenarios[0].shortfallMin,30);
 assert.deepEqual(s[1].bottleneckLinkIds,['backup']);assert.equal(r.status,'RISK_IN_MODELED_WORLDS');
});
test('exact capacity threshold is feasible',()=>{
 const g=parallel(),p=pparallel(g);p.demandMbps=6000;
 assert.equal(calc(g,p).status,'FEASIBLE_IN_ALL_MODELED_WORLDS');
});
test('shared link bottleneck is not double counted across routes',()=>{
 const g=graph([link('sa','S','A'),link('sb','S','B'),link('ac','A','C'),link('bc','B','C'),link('ct','C','T')],[],['S','A','B','C','T']);
 const p=profile(g,15000);p.links.find(l=>l.linkId==='ct').capacityMbps=10000;
 const s=slices(calc(g,p))[0];assert.equal(s.maxDeliverableMbps,10000);
 assert.equal(s.shortfallMbps,5000);assert.deepEqual(s.bottleneckLinkIds,['ct']);
});
test('all routes removed is a modeled route outage, counted separately',()=>{
 const g=parallel();g.jobs.push(job('J2','link:backup'));
 const r=calc(g),s=slices(r)[1];
 assert.equal(s.status,'NO_ROUTE_IN_MODEL');assert.equal(s.maxDeliverableMbps,0);
 assert.equal(r.scenarios[0].noRouteMin,30);assert.equal(r.scenarios[0].shortfallMin,0);
});
test('shared risk changes all affected paths at once',()=>{
 const g=parallel();g.links.forEach(l=>l.resourceIds=['duct']);g.jobs=[job('J1','duct')];
 assert.equal(slices(calc(g))[1].status,'NO_ROUTE_IN_MODEL');
});
test('maintenance boundaries are half open and unrelated slices restored',()=>{
 const g=parallel();g.jobs.push(job('J2','link:backup',60,30));
 const s=slices(calc(g));
 assert.deepEqual(s.map(i=>i.activeJobIds),[[],['J1'],['J2'],[]]);
 assert.deepEqual(s.map(i=>i.maxDeliverableMbps),[20000,10000,10000,20000]);
});
test('missing/stale/unspecified reserved load cannot certify feasibility',()=>{
 const g=parallel(),p=pparallel(g);p.links[1].reservedMbps=null;
 let r=calc(g,p),s=slices(r)[1];
 assert.equal(s.maxDeliverableMbps,null);assert.equal(s.knownCapacityLowerBoundMbps,0);
 assert.deepEqual(s.missingLinkIds,['backup']);assert.equal(r.status,'INSUFFICIENT_EVIDENCE');
 p.links[1].reservedMbps=0;p.links[1].observedAt='2026-12-19T10:00:00Z';
 assert.equal(slices(calc(g,p))[1].status,'INSUFFICIENT_EVIDENCE');
 p.links[1].observedAt=stamp;p.links[1].lastChangedAt='2026-12-19T12:05:00Z';
 assert.equal(calc(g,p).coverageComplete,false);
 p.links.pop();assert.equal(calc(g,p).coverageComplete,false);
});
test('unknown or stale traffic demand is not treated as zero',()=>{
 const g=parallel(),p=pparallel(g);p.demandObservedAt=null;
 assert.equal(slices(calc(g,p))[0].shortfallMbps,null);
 p.demandObservedAt=stamp;p.demandMbps=null;
 assert.equal(calc(g,p).status,'INSUFFICIENT_EVIDENCE');
});
test('incomplete topology, unattested capacity or unmapped maintenance is insufficient',()=>{
 const g=parallel(),p=profile(g);g.hypothesisCoverageComplete=false;
 assert.equal(calc(g,p).coverageComplete,false);
 g.hypothesisCoverageComplete=true;p.coverageAttested=false;
 assert.equal(calc(g,p).status,'INSUFFICIENT_EVIDENCE');
 p.coverageAttested=true;g.jobs[0].affectedResourceIds=['unknown'];
 assert.equal(calc(g,p).coverageComplete,false);
});
test('background over-reservation leaves zero available bandwidth',()=>{
 const g=parallel(),p=pparallel(g);p.links[1].reservedMbps=11000;
 assert.equal(slices(calc(g,p))[1].maxDeliverableMbps,0);
 assert.equal(slices(calc(g,p))[1].status,'CAPACITY_SHORTFALL_IN_MODEL');
});
test('version binding, duplicate and malformed inputs fail explicitly',()=>{
 const g=parallel(),p=profile(g);
 assert.throws(()=>calc(g,p,'other'),e=>e instanceof CapacityError&&e.code==='STALE_INPUT');
 const bad=()=>structuredClone(p);
 for(const modify of [
  p=>p.links.push(p.links[0]),p=>p.links[0].linkId='other',p=>p.links[0].capacityMbps=-1,
  p=>p.links[0].reservedMbps=0.5,p=>p.demandMbps=Infinity,p=>p.demandObservedAt='2026-12-20T00:00:00Z',
  p=>p.asOf='2026-02-30T12:00:00Z',p=>p.maxAgeMin=0,p=>p.serviceId='other'
 ]){const b=bad();modify(b);assert.throws(()=>calc(g,b),e=>e instanceof CapacityError);}
});
test('both routing directions, escaped IDs and parallel links are correctly accounted',()=>{
 const g=graph([link('S>one%','A','S'),link('toT','A','T','DIRECTED'),link('direct','S','T','DIRECTED'),
   link('wrong','T','S','DIRECTED')],[],['S','A','T']);
 const s=slices(calc(g,profile(g,25000)))[0];
 assert.equal(s.maxDeliverableMbps,20000);assert.deepEqual(s.exampleFlows.map(f=>f.linkId).sort(),['S>one%','direct','toT'].sort());
});
test('physical hypotheses are evaluated independently using exact graph worlds',()=>{
 const g=JSON.parse(readFileSync(new URL('../fixtures/graph-demo-input.json',import.meta.url),'utf8'));
 const p=profile(g,15000,g.links.map(l=>record(l.id,10000)));
 const r=calc(g,p);
 assert.deepEqual(r.scenarios.map(s=>s.scenarioId),['world:E-001=yes','world:E-001=no']);
 assert.ok(r.scenarios[0].noRouteMin>r.scenarios[1].noRouteMin);
 assert.ok(r.scenarios.some(s=>s.shortfallMin>0));
});
test('result deterministic with input ordering and no mutation',()=>{
 const g=parallel(),p=pparallel(g),before=JSON.stringify([g,p]);
 const a=calc(g,p);assert.equal(JSON.stringify([g,p]),before);
 g.links.reverse();g.nodes.reverse();p.links.reverse();
 assert.deepEqual(calc(g,p),a);
});
test('exact max flow equals independent brute-force min cut on randomized small graphs',()=>{
 let seed=9231;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%1000;};
 const nodes=['S','A','B','C','T'];
 for(let trial=0;trial<80;trial++){
  const links=[link('base','S','T','DIRECTED')];
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
   if(rnd()%3===0)continue;
   const [a,b]=rnd()%2===0?[nodes[i],nodes[j]]:[nodes[j],nodes[i]];
   links.push(link('L'+i+j,a,b,rnd()%2===0?'DIRECTED':'BIDIRECTIONAL'));
  }
  const g=graph(links,[],nodes),p=profile(g,1000,links.map(l=>record(l.id,1+rnd()%20)));
  const s=slices(calc(g,p))[0];
  let min=Infinity;
  for(let mask=0;mask<8;mask++){
   const left=new Set(['S',...nodes.slice(1,4).filter((_,i)=>mask&(1<<i))]);
   let cut=0;
   for(const l of links){
    const crossing=left.has(l.from)&&!left.has(l.to)||l.direction==='BIDIRECTIONAL'&&left.has(l.to)&&!left.has(l.from);
    if(crossing)cut+=p.links.find(r=>r.linkId===l.id).capacityMbps;
   }
   min=Math.min(min,cut);
  }
  assert.equal(s.maxDeliverableMbps,min);
  const balance=new Map(nodes.map(n=>[n,0]));
  for(const f of s.exampleFlows){
   assert.ok(f.flowMbps<=f.availableMbps);
   balance.set(f.from,balance.get(f.from)-f.flowMbps);balance.set(f.to,balance.get(f.to)+f.flowMbps);
  }
  assert.equal(balance.get('S'),-min);assert.equal(balance.get('T'),min);
  for(const n of nodes.slice(1,4))assert.equal(balance.get(n),0);
 }
});
