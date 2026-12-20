import test from 'node:test';
import assert from 'node:assert/strict';
import demoInput from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import {analyzeMaintenance} from '../src/engine/index.ts';
import {createConfiguredHistoryStore,createConfiguredHistoryHandlers,MAX_HISTORY} from '../src/site-config-history.mjs';

const config={version:1,jira:{projectKey:'LAB',fields:{jobId:'customfield_20001',plannedStart:'customfield_20002',
plannedEnd:'customfield_20003',resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'},
tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},jsm:null,confluence:null,assets:null};
const ctx={accountId:'admin',extension:{issue:{key:'LAB-4'}}};
const date=m=>new Date(Date.parse(demoInput.horizonStart)+m*60000).toISOString();
const f=config.jira.fields;
function fixture(){
  const data=new Map(),state={revision:1,admin:true,ready:true,reads:0};
  const records=Object.fromEntries(demoInput.jobs.map((j,i)=>{
    const key=config.jira.tasks[j.id];
    return [key,{id:String(100+i),key,fields:{project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],
      updated:date(0),[f.jobId]:j.id,[f.plannedStart]:date(j.startMin),[f.plannedEnd]:date(j.startMin+j.durationMin),
      [f.resources]:j.affectedResourceIds.join(','),[f.maxDelay]:j.maxDelayMin,[f.delayCost]:j.delayCostPerMin}}];
  }));
  const kvs={get:async k=>structuredClone(data.get(k)),set:async(k,v,opts)=>{
    assert.equal(opts.keyPolicy,'FAIL_IF_EXISTS');if(data.has(k))throw Error('exists');data.set(k,structuredClone(v));
  }};
  const deps={store:{load:async()=>({state:'DRAFT',revision:state.revision,config})},
    history:createConfiguredHistoryStore(kvs),checkAdmin:async()=>state.admin,diagnose:async()=>({jiraReady:state.ready}),
    readIssue:async key=>{state.reads++;return structuredClone(records[key]);},demoInput,analyze:analyzeMaintenance,
    now:()=>new Date('2026-12-21T00:00:00Z')};
  const h=createConfiguredHistoryHandlers(deps);
  return {data,records,state,kvs,deps,h,record:(payload={expectedRevision:1,confirmed:true},context=ctx)=>h.record({payload,context}),
    list:(payload={expectedRevision:1},context=ctx)=>h.list({payload,context})};
}
test('real model history captures only minimal summary and never changes Jira',async()=>{
  const s=fixture(),before=structuredClone(s.records);
  const result=await s.record();
  assert.equal(result.ok,true);assert.equal(result.saveStatus,'SAVED');
  assert.equal(result.entries[0].status,'CONFIRMED_OUTAGE');
  assert.deepEqual(result.entries[0].scenarios.map(x=>x.outageMin),[15,60]);
  assert.deepEqual(s.records,before);assert.equal(result.comparison,null);
  assert.ok(!JSON.stringify(result).includes('snapshotId'));assert.ok(!JSON.stringify(result).includes('fingerprint'));
  assert.equal(s.data.size,1);
});
test('fresh snapshot comparison measures modeled 15/60 to 0/0, not actual downtime',async()=>{
  const s=fixture();await s.record();
  const row=s.records['LAB-8'].fields;row[f.plannedStart]=date(105);row[f.plannedEnd]=date(165);row.updated=date(5);
  const r=await s.record();assert.equal(r.ok,true);
  assert.equal(r.comparison.toStatus,'SAFE_IN_MODEL');
  assert.deepEqual(r.comparison.scenarios.map(x=>x.deltaMin),[-15,-60]);
  assert.equal((await s.list()).entries.length,2);
});
test('same snapshot deduplicates even concurrent saves',async()=>{
  const s=fixture();const both=await Promise.all([s.record(),s.record()]);
  assert.ok(both.every(x=>x.ok));assert.deepEqual(both.map(x=>x.saveStatus).sort(),['SAVED','UNCHANGED']);
  assert.equal(s.data.size,1);
});
test('explicit confirmation and trusted context required; forged selectors rejected',async()=>{
  const s=fixture();
  for(const p of [{expectedRevision:1},{expectedRevision:1,confirmed:false},{expectedRevision:1,confirmed:true,issueKey:'LAB-8'}])
    assert.equal((await s.record(p)).ok,false);
  assert.equal((await s.record(undefined,{...ctx,accountId:''})).ok,false);
  assert.equal((await s.record(undefined,{...ctx,extension:{issue:{key:'CWMAINT-1'}}})).ok,false);
  s.state.admin=false;assert.equal((await s.list()).error.code,'FORBIDDEN');assert.equal(s.data.size,0);
});
test('current access and diagnostic checks are required for history reads',async()=>{
  const s=fixture();await s.record();s.state.ready=false;assert.equal((await s.list()).ok,false);
  s.state.ready=true;delete s.records['LAB-8'];assert.equal((await s.list()).ok,false);
});
test('different revision or actual issue identities cannot expose old history',async()=>{
  const s=fixture();await s.record();s.records['LAB-8'].id='9876';
  assert.equal((await s.list()).entries.length,0);
  s.records['LAB-8'].id='101';s.state.revision=2;
  assert.equal((await s.list()).error.code,'SITE_CONFIG_CONFLICT');
  assert.equal((await s.list({expectedRevision:2})).entries.length,0);
  assert.equal(s.data.size,1);
});
test('malformed or duplicate Jira identities fail closed',async()=>{
  const s=fixture();s.records['LAB-8'].id='100';assert.equal((await s.record()).ok,false);
  s.records['LAB-8'].id='bad';assert.equal((await s.record()).ok,false);assert.equal(s.data.size,0);
});
test('revision drift while reading prevents storage',async()=>{
  const s=fixture();const read=s.deps.readIssue;
  const h=createConfiguredHistoryHandlers({...s.deps,readIssue:async(...a)=>{s.state.revision=2;return read(...a);}});
  assert.equal((await h.record({context:ctx,payload:{expectedRevision:1,confirmed:true}})).error.code,'SITE_CONFIG_CONFLICT');
  assert.equal(s.data.size,0);
});
test('corrupt stored data and storage exception fail closed without leaking details',async()=>{
  const s=fixture();await s.record();const key=[...s.data.keys()][0];
  s.data.get(key).status='BAD';assert.equal((await s.list()).error.code,'HISTORY_UNAVAILABLE');
  const h=createConfiguredHistoryHandlers({...s.deps,history:{list:async()=>{throw Error('secret');}}});
  const result=await h.list({context:ctx,payload:{expectedRevision:1}});
  assert.equal(result.ok,false);assert.ok(!JSON.stringify(result).includes('secret'));
});
test('bounded append-only storage retains previous entries without overwriting',async()=>{
  const s=fixture(),history=s.deps.history,scope='a'.repeat(64),ids=['independent','shared-ac'];
  for(let i=1;i<=MAX_HISTORY+1;i++){
    const r=await history.append(scope,ids,{snapshotId:i.toString(16).padStart(64,'0'),status:'SAFE_IN_MODEL',
      scenarios:ids.map(scenarioId=>({scenarioId,outageMin:0}))},s.deps.now);
    assert.equal(r.status,i<=MAX_HISTORY?'SAVED':'LIMIT_REACHED');
  }
  assert.equal(s.data.size,MAX_HISTORY);assert.equal((await history.list(scope,ids))[0].slot,1);
});

test('queued audit and status require same current authorization and exact saved revision',async()=>{
  const s=fixture();await s.record();const calls=[];
  const audit={start:async(scope,rows)=>{calls.push({scope,rows});return {ok:true,status:'QUEUED'};},
    status:async(scope,rows)=>{calls.push({scope,rows});return {ok:true,status:'COMPLETED'};}};
  const h=createConfiguredHistoryHandlers({...s.deps,audit});
  assert.equal((await h.queue({context:ctx,payload:{expectedRevision:1}})).ok,false);
  assert.equal((await h.queue({context:ctx,payload:{expectedRevision:1,confirmed:true,scope:'forged'}})).ok,false);
  assert.equal((await h.queue({context:ctx,payload:{expectedRevision:1,confirmed:true}})).status,'QUEUED');
  assert.equal(calls[0].rows.length,1);
  assert.equal((await h.auditStatus({context:ctx,payload:{expectedRevision:1}})).status,'COMPLETED');
  assert.equal(calls[0].scope,calls[1].scope);
  s.state.admin=false;assert.equal((await h.auditStatus({context:ctx,payload:{expectedRevision:1}})).ok,false);
  assert.equal(calls.length,2);
});
