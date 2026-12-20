import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeInventory,importInventoryJson,importInventoryCsv,importNetBoxRecords,
  assessInventory,prepareInventoryAnalysis,compareInventorySnapshots,InventoryError } from '../inventory.ts';
import { buildGraphAnalysisInput, GraphBuildError } from '../graph.ts';
import { analyzeMaintenance } from '../index.ts';
const original=JSON.parse(readFileSync(new URL('../fixtures/graph-demo-input.json',import.meta.url),'utf8'));
const meta={snapshotId:'snap-1',scopeId:original.serviceId,capturedAt:'2026-12-19T12:00:00Z',
  sourceComplete:true,coverageAttested:true};
const policy={asOf:'2026-12-19T12:10:00Z',maxSnapshotAgeMin:60,maxPhysicalAgeMin:1440};
const snapshot=()=>({...meta,source:'JSON',nodes:structuredClone(original.nodes),links:original.links.map(l=>({...l,
  lastChangedAt:'2026-12-19T09:00:00Z',physicalVerifiedAt:'2026-12-19T10:00:00Z'}))});
const plan=()=>{const {nodes,links,...p}=structuredClone(original);return {...p,inventorySnapshotId:meta.snapshotId};};
const calc=(s,p=plan(),f=policy)=>{
  const prep=prepareInventoryAnalysis(s,p,f), input=buildGraphAnalysisInput(prep.graph);
  return {prep,input,result:analyzeMaintenance(input)};
};
const raises=(fn,code='INVALID_INPUT')=>assert.throws(fn,e=>e instanceof InventoryError&&e.code===code);
test('canonical normalized inventory feeds graph and preserves the reference demo',()=>{
  const s=snapshot(),before=JSON.stringify(s);
  const {prep,result,input}=calc(importInventoryJson(JSON.stringify(s)));
  assert.equal(input.coverageComplete,true);
  assert.equal(prep.assessment.coverageComplete,true);
  assert.deepEqual(result.scenarioResults.map(x=>x.outageMin),[60,15]);
  assert.equal(result.shift.delayMin,75);
  assert.equal(JSON.stringify(s),before);
});
test('CSV and JSON represent the same inventory and support escaped quotes and CRLF',()=>{
  const s=snapshot();
  s.nodes[0].name='Edge, "A"';
  const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  const csv=['kind,id,name,from,to,direction,resourceIds,lastChangedAt,physicalVerifiedAt',
    ...s.nodes.map(n=>['node',n.id,n.name,'','','',(n.resourceIds??[]).join(';'),'',''].map(quote).join(',')),
    ...s.links.map(l=>['link',l.id,'',l.from,l.to,l.direction,l.resourceIds.join(';'),l.lastChangedAt,l.physicalVerifiedAt].map(quote).join(','))].join('\r\n');
  const normalized=normalizeInventory(s);
  assert.deepEqual(importInventoryCsv('\uFEFF'+csv,meta),{...normalized,source:'CSV'});
});
test('malformed CSV and JSON fail closed',()=>{
  raises(()=>importInventoryCsv('kind,id',meta));
  raises(()=>importInventoryCsv('kind,id,name,from,to,direction,resourceIds,lastChangedAt,physicalVerifiedAt\n"node',meta));
  raises(()=>importInventoryJson('{'));
  raises(()=>importInventoryJson('{}'));
  raises(()=>importInventoryJson(' '.repeat(4_000_001)),'LIMIT_EXCEEDED');
});
test('unknown endpoints and duplicate record/resource IDs are rejected',()=>{
  const s=snapshot(); s.nodes.push(s.nodes[0]); raises(()=>normalizeInventory(s));
  const t=snapshot();t.links[0].from='nonexistent';raises(()=>normalizeInventory(t));
  const u=snapshot();u.links[0].resourceIds=['x','x'];raises(()=>normalizeInventory(u));
});
test('empty inventory cannot have a complete coverage assessment',()=>{
  const s=snapshot();s.nodes=[];s.links=[];
  assert.equal(assessInventory(s,policy).coverageComplete,false);
  assert.equal(assessInventory(s,policy).findings[0].code,'EMPTY_TOPOLOGY');
});
test('expired snapshot blocks a safe result even without scheduled maintenance',()=>{
  const p=plan();p.jobs=[];
  const {prep,result}=calc(snapshot(),p,{...policy,maxSnapshotAgeMin:5});
  assert.equal(prep.assessment.findings[0].code,'SNAPSHOT_STALE');
  assert.equal(result.status,'INSUFFICIENT_EVIDENCE');
});
test('missing physical attestation and freshness on individual links are detected',()=>{
  const s=snapshot();s.links[0].physicalVerifiedAt=null;
  s.links[1].physicalVerifiedAt='2026-12-18T09:00:00Z';
  const result=assessInventory(s,policy);
  assert.equal(result.coverageComplete,false);
  assert.deepEqual(result.findings.map(f=>f.code).sort(),['PHYSICAL_MISSING','PHYSICAL_STALE']);
});
test('verification predating topology change is stale even if within freshness age',()=>{
  const s=snapshot();s.links[0].lastChangedAt='2026-12-19T11:00:00Z';
  assert.equal(assessInventory(s,policy).findings[0].code,'PHYSICAL_STALE');
});
test('scope completeness and attestation are both required',()=>{
  const s=snapshot();s.sourceComplete=false;s.coverageAttested=false;
  assert.deepEqual(assessInventory(s,policy).findings.map(f=>f.code),['SOURCE_INCOMPLETE','COVERAGE_UNATTESTED']);
});
test('unknown maintenance resources prevent false safety',()=>{
  const p=plan();p.jobs=[p.jobs[0]];p.jobs[0].affectedResourceIds=['not-in-inventory'];
  const {prep,result}=calc(snapshot(),p);
  assert.equal(prep.assessment.findings[0].code,'UNMAPPED_JOB_RESOURCE');
  assert.equal(result.status,'INSUFFICIENT_EVIDENCE');
});
test('hypothesis-only physical resources are valid maintenance references',()=>{
  const p=plan();p.jobs=[p.jobs[0]];p.jobs[0].affectedResourceIds=['new-world-resource'];
  p.hypotheses[0].yes.linkResourceOverrides['L-S-A'].push('new-world-resource');
  assert.equal(prepareInventoryAnalysis(snapshot(),p,policy).assessment.coverageComplete,true);
});
test('plan is version-bound and scope-bound',()=>{
  const p=plan();p.inventorySnapshotId='old';
  raises(()=>prepareInventoryAnalysis(snapshot(),p,policy),'STALE_INPUT');
  raises(()=>prepareInventoryAnalysis(snapshot(),{...plan(),serviceId:'other'},policy));
});
test('timestamps cannot postdate capture and invalid civil dates are rejected',()=>{
  const s=snapshot();s.links[0].physicalVerifiedAt='2026-12-20T00:00:00Z';raises(()=>normalizeInventory(s));
  const t=snapshot();t.capturedAt='2026-02-30T12:00:00Z';raises(()=>normalizeInventory(t));
  raises(()=>assessInventory(snapshot(),{...policy,asOf:'2026-12-19T11:00:00Z'}));
});
test('change detection is deterministic, canonicalizes bidirectional endpoint order',()=>{
  const a=snapshot(),b=structuredClone(a);b.snapshotId='snap-2';b.nodes.reverse();b.links.reverse();
  for(const l of b.links)[l.from,l.to]=[l.to,l.from];
  assert.equal(compareInventorySnapshots(a,b).topologyChanged,false);
  assert.equal(compareInventorySnapshots(a,b).requiresReanalysis,true);
  b.links[0].resourceIds=['new-duct'];const changed=compareInventorySnapshots(a,b);
  assert.equal(changed.topologyChanged,true);assert.deepEqual(changed.links.changed,[b.links[0].id]);
});
test('detect added and removed records and reject mutable revision reuse',()=>{
  const a=snapshot(),b=structuredClone(a);b.snapshotId='snap-2';const removed=b.links.pop();
  b.links.push({...b.links[0],id:'new-link'});
  const d=compareInventorySnapshots(a,b);
  assert.deepEqual(d.links.added,['new-link']);assert.deepEqual(d.links.removed,[removed.id]);
  raises(()=>compareInventorySnapshots(a,{...b,snapshotId:a.snapshotId}));
});
const nb=()=>({
  devices:[{id:1,name:'Router 1',status:{value:'active'}},{id:2,name:'Router 2',status:{value:'active'}}],
  interfaces:[{id:11,device:{id:1},enabled:true},{id:22,device:{id:2},enabled:true}],
  cables:[{id:5,status:{value:'active'},a_terminations:[{object_type:'dcim.interface',object_id:11}],
    b_terminations:[{object_type:'dcim.interface',object_id:22}],last_updated:'2026-12-19T09:00:00Z',
    custom_fields:{routeguard_srlg_ids:['duct-1'],routeguard_physical_verified_at:'2026-12-19T10:00:00Z'}}]});
test('NetBox direct interface cable records map to stable graph IDs',()=>{
  const {snapshot:s,warnings}=importNetBoxRecords(nb(),meta);
  assert.deepEqual(warnings,[]);assert.equal(s.links[0].id,'nb-cable-5');
  assert.equal(s.links[0].from,'nb-device-1');assert.deepEqual(s.links[0].resourceIds,['duct-1']);
  const p=plan();p.sourceNodeId='nb-device-1';p.targetNodeId='nb-device-2';p.hypotheses=[];p.evidence=[];p.jobs=[];
  assert.equal(calc(s,p).result.status,'SAFE_IN_MODEL');
});
test('unmodeled patch/circuit or multipoint termination forces incomplete snapshot',()=>{
  const records=nb();
  records.cables.push({...records.cables[0],id:6,a_terminations:[{object_type:'dcim.frontport',object_id:11}]});
  const {snapshot:s,warnings}=importNetBoxRecords(records,meta);
  assert.equal(s.links.length,1);assert.equal(s.sourceComplete,false);
  assert.deepEqual(warnings,[{code:'UNSUPPORTED_RECORD',recordId:'nb-cable-6'}]);
});
test('missing NetBox custom fields do not fabricate physical diversity',()=>{
  const records=nb();delete records.cables[0].custom_fields;
  const {snapshot:s,warnings}=importNetBoxRecords(records,meta);
  assert.deepEqual(s.links[0].resourceIds,[]);
  assert.equal(warnings[0].code,'PHYSICAL_DATA_MISSING');
  assert.equal(assessInventory(s,policy).coverageComplete,false);
});
test('partial NetBox page collection and disabled interfaces cannot establish completeness',()=>{
  const records=nb();records.interfaces[0].enabled=false;
  const r=importNetBoxRecords(records,{...meta,sourceComplete:false});
  assert.equal(r.snapshot.sourceComplete,false);
  assert.equal(r.snapshot.links.length,0);assert.equal(assessInventory(r.snapshot,policy).coverageComplete,false);
  raises(()=>importNetBoxRecords({...nb(),devices:{count:2,next:'url',results:nb().devices}},meta));
});
test('large inventory is accepted for drift, not silently truncated for the graph engine',()=>{
  const s=snapshot();for(let i=0;i<40;i++)s.nodes.push({id:'extra-'+i,name:'extra-'+i});
  assert.equal(normalizeInventory(s).nodes.length,45);
  const prepared=prepareInventoryAnalysis(s,plan(),policy);
  assert.throws(()=>buildGraphAnalysisInput(prepared.graph),e=>e instanceof GraphBuildError&&e.code==='LIMIT_EXCEEDED');
});
test('real NetBox connected cables are usable while planned or decommissioning cables remain excluded',()=>{
  for (const value of ['connected','planned','decommissioning','unknown']) {
    const records=nb();
    records.cables[0].status={value};
    const {snapshot:s}=importNetBoxRecords(records,meta);
    assert.equal(s.links.length, value==='connected'?1:0);
    assert.equal(s.sourceComplete,value==='connected');
  }
});
