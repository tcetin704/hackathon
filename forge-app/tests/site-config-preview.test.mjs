import test from 'node:test';
import assert from 'node:assert/strict';
import demoInput from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import { analyzeMaintenance } from '../src/engine/index.ts';
import { previewConfiguredMaintenance } from '../src/site-config-preview.mjs';
import { createSiteConfigHandlers } from '../src/site-config-handlers.mjs';
import { parseMaintenanceJob } from '../src/jira-maintenance-input.mjs';

const config = {version:1,jira:{projectKey:'LAB',fields:{
  jobId:'customfield_20001',plannedStart:'customfield_20002',plannedEnd:'customfield_20003',
  resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'
},tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},jsm:null,confluence:null,assets:null};
const date = min => new Date(Date.parse(demoInput.horizonStart)+min*60000).toISOString();
const version = date(0);
function records() {
  return Object.fromEntries(demoInput.jobs.map(job=>{
    const key=config.jira.tasks[job.id], f=config.jira.fields;
    return [key,{key,fields:{project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],
      updated:version,[f.jobId]:job.id,[f.plannedStart]:date(job.startMin),
      [f.plannedEnd]:date(job.startMin+job.durationMin),[f.resources]:job.affectedResourceIds.join(','),
      [f.maxDelay]:job.maxDelayMin,[f.delayCost]:job.delayCostPerMin}}];
  }));
}
function adapters(data=records()) {
  const reads=[];
  return {reads,demoInput,analyze:analyzeMaintenance,readIssue:async(key,fields)=>{
    reads.push(key);assert.deepEqual(fields,[...Object.values(config.jira.fields),'project','labels','updated']);
    return structuredClone(data[key]);
  }};
}
test('configured Jira keys drive the real engine, with no legacy fields or writable output',async()=>{
  const a=adapters(), result=await previewConfiguredMaintenance(config,'LAB-4',a);
  assert.equal(result.ok,true);assert.equal(result.source,'SITE_CONFIG_PREVIEW');
  assert.equal(result.readOnly,true);assert.equal(result.preview.status,'CONFIRMED_OUTAGE');
  assert.deepEqual(result.preview.scenarioResults.map(s=>s.outageMin),[15,60]);
  assert.deepEqual(a.reads.sort(),['LAB-4','LAB-8','LAB-9']);
  for(const key of ['analysisFingerprint','scheduleProposal','conflictLinkProposals','jiraJobs']) assert.ok(!(key in result));
  assert.ok(!('shift' in result.preview));
});
test('legacy or unrelated issue cannot trigger configured preview reads',async()=>{
  const a=adapters();
  for(const key of ['CWMAINT-1','LAB-999',null]) assert.equal((await previewConfiguredMaintenance(config,key,a)).ok,false);
  assert.equal(a.reads.length,0);
});
test('wrong job, missing label, invalid resources, date or updated field fails closed',async()=>{
  for(const mutate of [
    r=>r.fields.customfield_20001='J999',r=>r.fields.labels=[],r=>r.fields.labels='cutwitness-demo cutwitness-maintenance',
    r=>r.fields.customfield_20004='R-UNKNOWN',r=>r.fields.customfield_20003=date(500),r=>delete r.fields.updated,
    r=>r.fields.project.key='OTHER',r=>r.key='LAB-999'
  ]){
    const data=records();mutate(data['LAB-4']);
    assert.equal((await previewConfiguredMaintenance(config,'LAB-4',adapters(data))).ok,false);
  }
});
test('denied read is sanitized',async()=>{
  const a=adapters();a.readIssue=async()=>{throw Error('private data');};
  const r=await previewConfiguredMaintenance(config,'LAB-4',a);
  assert.equal(r.error.code,'PREVIEW_UNAVAILABLE');assert.ok(!JSON.stringify(r).includes('private data'));
});
test('shared legacy parser preserves model job shape',()=>{
  const issue=records()['LAB-4'];
  const job=parseMaintenanceJob(issue,{key:'LAB-4',jobId:'J101'},{fieldIds:config.jira.fields,projectKey:'LAB',demoInput});
  assert.deepEqual(job,{...demoInput.jobs[0],issueKey:'LAB-4',sourceVersion:version});
});
const context={accountId:'admin',extension:{issue:{key:'LAB-4'}}};
const req=(payload={expectedRevision:1},ctx=context)=>({payload,context:ctx});
function service({admin=true,ready=true,revision=1}={}) {
  let current=revision, calls=0;
  const handlers=createSiteConfigHandlers({checkAdmin:async()=>admin,
    store:{load:async()=>({state:'DRAFT',revision:current,config}),append:()=>assert.fail('not a write')},
    diagnose:async()=>({bindingsReady:ready}),
    preview:async(c,key)=>{calls++;return previewConfiguredMaintenance(c,key,adapters());}
  });
  return {handlers,calls:()=>calls,setRevision:r=>current=r};
}
test('preview requires administrator and saved revision, not arbitrary client configuration',async()=>{
  assert.equal((await service({admin:false}).handlers.preview(req())).error.code,'FORBIDDEN');
  const s=service();
  for(const payload of [{expectedRevision:0},{expectedRevision:1,config},{expectedRevision:1,issueKey:'LAB-9'}])
    assert.equal((await s.handlers.preview(req(payload))).error.code,'INVALID_REVISION');
  assert.equal((await s.handlers.preview(req({expectedRevision:2}))).error.code,'SITE_CONFIG_CONFLICT');
  assert.equal(s.calls(),0);
});
test('preview requires configured issue and fresh successful product diagnostics',async()=>{
  const s=service({ready:false});
  assert.equal((await s.handlers.preview(req())).error.code,'PRODUCT_BINDINGS_INVALID');
  assert.equal(s.calls(),0);
  const q=service();
  assert.equal((await q.handlers.preview(req({expectedRevision:1},{...context,extension:{issue:{key:'OTHER-1'}}}))).error.code,'INVALID_INPUT');
  assert.equal(q.calls(),0);
});
test('valid saved revision produces read-only preview, never appends',async()=>{
  const s=service();const result=await s.handlers.preview(req());
  assert.equal(result.ok,true);assert.equal(result.revision,1);assert.equal(result.readOnly,true);assert.equal(s.calls(),1);
});
test('revision changes during analysis cause conflict, not stale output',async()=>{
  let reads=0;
  const handlers=createSiteConfigHandlers({checkAdmin:async()=>true,
    store:{load:async()=>({state:'DRAFT',revision:++reads,config})},
    diagnose:async()=>({bindingsReady:true}),preview:async()=>({ok:true,readOnly:true})});
  assert.equal((await handlers.preview(req())).error.code,'SITE_CONFIG_CONFLICT');
});
