import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerificationLinkStore,matchesVerificationRequest} from '../src/site-config-verification-links.mjs';
const plan={revision:1,issueKey:'LAB-4',issueIdentities:{'LAB-4':'101'},serviceId:'SVC-001',horizonStart:'2026-12-20',
config:{jira:{tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},jsm:{serviceDeskId:'21',requestTypeId:'111'}}};
const request={issueKey:'HELP-17',issueId:'777',serviceDeskId:'21',requestTypeId:'111'};
function fixture(){
  const rows=new Map(),kvs={get:async k=>structuredClone(rows.get(k)),set:async(k,v,o)=>{
    assert.equal(o.keyPolicy,'FAIL_IF_EXISTS');if(rows.has(k))throw Error('exists');rows.set(k,structuredClone(v));
  }};
  return {rows,s:createVerificationLinkStore(kvs)};
}
test('verification provenance is immutable and scoped to exact binding and real source identity',async()=>{
  const {s,rows}=fixture();await s.record(plan,request);await s.record(plan,request);
  assert.deepEqual(await s.load(plan,'101'),{requestKey:'HELP-17',requestId:'777'});
  assert.equal(await s.load({...plan,revision:2},'101'),null);assert.equal(await s.load(plan,'102'),null);
  await assert.rejects(s.record(plan,{...request,issueKey:'HELP-18'}));assert.equal(rows.size,1);
});
test('unexpected destination or missing identities prevent provenance registration',async()=>{
  const {s,rows}=fixture();
  for(const r of [{...request,requestTypeId:'999'},{...request,issueId:undefined},{...request,issueKey:'LAB-8'}])
    await assert.rejects(s.record(plan,r));
  await assert.rejects(s.record({...plan,issueIdentities:{}},request));assert.equal(rows.size,0);
});
test('request read verifies numeric identity, key and binding; corruption fails closed',async()=>{
  const {s,rows}=fixture();await s.record(plan,request);
  const r=await s.load(plan,'101');assert.equal(matchesVerificationRequest({...request,issueId:777},r,plan.config.jsm),true);
  assert.equal(matchesVerificationRequest({...request,issueId:'778'},r,plan.config.jsm),false);
  rows.values().next().value.sourceId='999';await assert.rejects(s.load(plan,'101'));
});
