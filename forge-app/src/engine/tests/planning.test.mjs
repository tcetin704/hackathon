import test from 'node:test';
import assert from 'node:assert/strict';
import { pullNetBox, makeExport } from '../../../tools/netbox-export.mjs';
import { readExport, comparePlans, defaults, demoModel, importedModel, slaImpact } from '../planning.mjs';
import fixture from '../fixtures/netbox-inventory-demo.json' with { type: 'json' };

const settings = { baseUrl:'https://inventory.example', token:'nbt_key.example', tag:'test' };
const demo = demoModel(fixture);
const captured = fixture.metadata.capturedAt;
const now = fixture.policy.asOf;
const selection = { from:'nb-device-1', to:'nb-device-5', resources:['group-1','group-2','group-3'], attested:true };
const load = (records = fixture.records) => readExport(JSON.stringify(makeExport(records, captured)));
function mockServer(change = () => {}) {
  const calls = [];
  async function request(url, init) {
    calls.push({url,init});
    const kind = url.pathname.split('/')[3];
    const rows = fixture.records[kind];
    const offset = Number(url.searchParams.get('offset'));
    const data = { count:rows.length, results:rows.slice(offset,offset+2).map(r=>({...r,tags:[{slug:'test'}]})),
      next:offset+2 < rows.length ? 'https://wrong.invalid/not-followed' : null };
    change(data,offset);
    return Response.json(data);
  }
  return { request, calls };
}

test('V9 paginates three scoped GETs, confines auth and imports their combined result',async()=>{
  const {request,calls}=mockServer();
  const records=await pullNetBox({...settings,request});
  assert.equal(calls.length,12);
  for (const {url,init} of calls) {
    assert.equal(url.origin, settings.baseUrl);
    assert.equal(url.searchParams.get('tag'),'test');
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    assert.equal(init.headers.Authorization,'Bearer nbt_key.example');
  }
  const snapshot=load(records);
  assert.equal(snapshot.nodes.length,5);
  assert.equal(snapshot.links.length,6);
  assert.equal(snapshot.coverageAttested,false);
  assert.doesNotMatch(JSON.stringify(snapshot),/Service edge|R-A|nbt_key|inventory.example/);
  assert.equal(snapshot.links[0].resourceIds[0],snapshot.links[1].resourceIds[0]);
  const r=comparePlans(importedModel(snapshot,selection,now));
  assert.deepEqual(r.plans.map(p=>p.maxOutage),[15,0,0]);
  assert.equal(r.plans[0].worstCredit,500);
  assert.equal(r.synthetic,false);
});
test('V9 legacy auth is explicit in request, not in errors',async()=>{
  const {request,calls}=mockServer();
  await pullNetBox({...settings,token:'legacy',request});
  assert.equal(calls[0].init.headers.Authorization,'Token legacy');
  await assert.rejects(pullNetBox({...settings,request:async()=>new Response('secret',{status:403})}),/^Error: NetBox request failed \(HTTP 403\).$/);
});
test('V9 invalid origin, credentials and tag fail before network access',async()=>{
  const {request,calls}=mockServer();
  for(const bad of [{baseUrl:'http://test'},{baseUrl:'https://a:b@test'},{baseUrl:'https://test/path'},{tag:''},{token:'x\ny'}])
    await assert.rejects(pullNetBox({...settings,...bad,request}));
  assert.equal(calls.length,0);
});
test('V9 truncated, reordered, inconsistent or unscoped pages cannot be exported',async()=>{
  for (const change of [d=>d.next=null,d=>d.results=[],d=>d.count=200000,d=>d.results.reverse(),
    d=>d.results[0].tags=[],(d,n)=>{if(n)d.count++;},d=>d.next=undefined]) {
    await assert.rejects(pullNetBox({...settings, request:mockServer(change).request}));
  }
});
test('V9 rejects malformed bundles, invalid graph sizes and unrelated JSON',()=>{
  for(const text of ['{}','x'.repeat(512001),'not json',JSON.stringify(fixture)]) assert.throws(()=>readExport(text));
  const bad=structuredClone(fixture.records);bad.cables=[];
  assert.throws(()=>makeExport(bad,captured));
});
test('V10 replays the 4-hour horizon without gaps or overlapping intervals',()=>{
  const result=comparePlans(demo);
  for(const p of result.plans) for(const w of p.worlds){
    let t=0;
    for(const interval of w.intervals) {
      assert.equal(interval.startMin,t);
      assert.ok(interval.endMin>t);
      t=interval.endMin;
    }
    assert.equal(t,240);
  }
});
test('V10 extra cable fault applies equally to the three schedules and ends exclusively',()=>{
  const r=comparePlans(demo,{failure:'link:nb-cable-3',failureStart:45,failureDuration:15});
  for(const p of r.plans) for(const w of p.worlds) {
    assert.deepEqual(w.intervals.filter(x=>x.activeJobIds.includes('Fault')).map(x=>[x.startMin,x.endMin]),[[45,60]]);
  }
  assert.equal(r.plans[2].maxOutage,15);
});
test('V10 never silently maps jobs to another service or to absent resources',()=>{
  assert.throws(()=>comparePlans(demo,{failure:'link:unknown'}));
  assert.throws(()=>comparePlans(demo,{failure:'R-A',failureStart:230,failureDuration:11}));
  assert.throws(()=>importedModel(load(),{...selection,to:selection.from},now));
  assert.throws(()=>importedModel(load(),{...selection,resources:['missing','','']},now));
});
test('V11 grace, service-wide cap, customer minutes and optional degradation',()=>{
  const world={noRouteMin:10,shortfallMin:30,insufficientMin:0};
  assert.deepEqual(slaImpact(world,defaults,true),{countedMin:10,excessMin:0,credit:0,customerOutageMin:500});
  assert.equal(slaImpact(world,{...defaults,countDegraded:true,cap:1200},true).credit,1200);
  assert.equal(slaImpact({...world,insufficientMin:1},defaults,true),null);
  assert.equal(slaImpact(world,defaults,false),null);
});
test('V11 incomplete exports, missing physical metadata, expired snapshots or no review withhold credit',()=>{
  const missing=structuredClone(fixture.records);delete missing.cables[0].custom_fields;
  const partial=structuredClone(fixture.records);partial.devices.push({id:99,status:'planned'});
  const inputs=[importedModel(load(),{...selection,attested:false},now),
    importedModel(load(),selection,'2026-12-20T12:00:00Z'),importedModel(load(partial),selection,now),
    importedModel(load(missing),{...selection,resources:['link:nb-cable-1','','']},now)];
  for (const m of inputs) for(const p of comparePlans(m).plans) {
    assert.equal(p.worstCredit,null);
    assert.equal(p.status,'INSUFFICIENT_EVIDENCE');
    assert.ok(p.worlds.every(w=>w.sla===null));
  }
});
test('V12 compares worlds separately, never sums mutually exclusive outages',()=>{
  const before=JSON.stringify(demo);
  const {plans}=comparePlans(demo);
  assert.deepEqual(plans.map(p=>p.maxOutage),[60,45,0]);
  assert.deepEqual(plans.map(p=>p.worstCredit),[5000,3500,0]);
  assert.equal(JSON.stringify(demo),before);
});
test('V12 connectivity restoration still detects 105 overloaded minutes at higher demand',()=>{
  const b=comparePlans(demo,{demand:15000,countDegraded:true}).plans[2];
  assert.equal(b.maxOutage,0);
  assert.equal(b.maxDegraded,105);
  assert.equal(b.worstCredit,9500);
  assert.equal(b.status,'RISK_IN_MODELED_WORLDS');
});
test('V12 identical plans match and out-of-window or fractional delays are refused',()=>{
  const r=comparePlans(demo,{planB:[0,0,0]});
  assert.deepEqual(r.plans[0].worlds,r.plans[2].worlds);
  for(const options of [{planA:[0,105,0]},{planB:[0,4,0]},{planA:[]},{demand:NaN},{rate:-1},{customers:1.5},{cap:Infinity}])
    assert.throws(()=>comparePlans(demo,options));
});
