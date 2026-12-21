import test from 'node:test';
import assert from 'node:assert/strict';
import {createConfiguredAsyncAudit,summarizeConfiguredHistory} from '../src/site-config-async-audit.mjs';
const scope='a'.repeat(64);
const record=(slot,status,a,b)=>({slot,recordedAt:'2026-12-21T00:00:00.000Z',status,scenarios:[{scenarioId:'independent',outageMin:a},{scenarioId:'shared-ac',outageMin:b}]});
const rows=[record(1,'CONFIRMED_OUTAGE',15,60),record(2,'SAFE_IN_MODEL',0,0)];
function fixture(){
  const data=new Map(),events=[];
  const kvs={get:async k=>structuredClone(data.get(k)),set:async(k,v,o)=>{
    if(o?.keyPolicy==='FAIL_IF_EXISTS'&&data.has(k))throw Error('exists');data.set(k,structuredClone(v));
  }};
  const queue={push:async e=>{events.push(structuredClone(e));return {jobId:'job-1'};}};
  let time=Date.parse('2026-12-21T01:00:00Z');
  const svc=createConfiguredAsyncAudit(kvs,queue,()=>new Date(time));
  return {svc,data,events,queue,kvs,advance:ms=>time+=ms};
}
test('risk audit calculates bounded scenario comparisons',()=>{
  const s=summarizeConfiguredHistory(rows);
  assert.equal(s.recordCount,2);assert.equal(s.latestStatus,'SAFE_IN_MODEL');
  assert.deepEqual(s.scenarios.map(x=>x.deltaMin),[-15,-60]);
  assert.deepEqual(s.scenarios.map(x=>x.maxOutageMin),[15,60]);
  assert.equal(summarizeConfiguredHistory(rows.slice(0,1)).scenarios[0].deltaMin,null);
});
test('queue and worker use immutable pinned records; new history cannot see old result',async()=>{
  const f=fixture();
  assert.equal((await f.svc.start(scope,rows)).status,'QUEUED');
  assert.deepEqual(Object.keys(f.events[0].body).sort(),['auditId','scope']);
  await f.svc.consume(f.events[0]);
  const result=await f.svc.status(scope,rows);assert.equal(result.status,'COMPLETED');
  assert.equal(result.summary.recordCount,2);
  assert.equal((await f.svc.status(scope,rows.slice(0,1))).status,'NO_AUDIT');
  assert.equal((await f.svc.status('b'.repeat(64),rows)).status,'NO_AUDIT');
  assert.ok(!JSON.stringify(result).includes('auditId'));
});
test('same snapshot concurrent queue requests push at most one event; repeated delivery retains result',async()=>{
  const f=fixture();
  await Promise.all([f.svc.start(scope,rows),f.svc.start(scope,rows)]);
  assert.equal(f.events.length,1);
  await Promise.all([f.svc.consume(f.events[0]),f.svc.consume(f.events[0])]);
  const result=await f.svc.status(scope,rows);
  f.advance(60000);await f.svc.consume(f.events[0]);
  assert.deepEqual(await f.svc.status(scope,rows),result);
  assert.equal((await f.svc.start(scope,rows)).status,'COMPLETED');
  assert.equal(f.events.length,1);
});
test('ambiguous submission is not automatically retried; delivered event can complete',async()=>{
  const f=fixture();f.queue.push=async e=>{f.events.push(e);throw Error('lost');};
  assert.equal((await f.svc.start(scope,rows)).status,'SUBMISSION_UNCONFIRMED');
  assert.equal((await f.svc.start(scope,rows)).status,'SUBMISSION_UNCONFIRMED');
  assert.equal(f.events.length,1);
  await f.svc.consume(f.events[0]);assert.equal((await f.svc.status(scope,rows)).status,'COMPLETED');
});
test('empty malformed and untrusted history rejected',async()=>{
  const f=fixture();assert.equal((await f.svc.start(scope,[])).error.code,'NO_HISTORY');
  for(const bad of [[{...rows[0],slot:2}],[{...rows[0],status:'BAD'}],[record(1,'SAFE_IN_MODEL',-1,0)]]){
    await assert.rejects(f.svc.start(scope,bad));
  }
  assert.equal(f.events.length,0);assert.equal(f.data.size,0);
});
test('missing event request and corrupted stored result fail closed',async()=>{
  const f=fixture();
  await f.svc.consume({body:{scope:'invalid',auditId:'bad'}});
  await assert.rejects(f.svc.consume({body:{scope,auditId:'b'.repeat(64)}}));
  await f.svc.start(scope,rows);await f.svc.consume(f.events[0]);
  const k=[...f.data.keys()].find(k=>k.endsWith(':outcome'));f.data.get(k).summary.recordCount=999;
  await assert.rejects(f.svc.status(scope,rows));
});
test('unconfirmed older request remains visible without retry',async()=>{
  const f=fixture();await f.svc.start(scope,rows);f.advance(97*3600000);
  assert.equal((await f.svc.status(scope,rows)).status,'UNCONFIRMED');
  await f.svc.start(scope,rows);assert.equal(f.events.length,1);
});

test('stored audit summary tolerates object key reordering but rejects value changes',async()=>{
  const f=fixture();await f.svc.start(scope,rows);await f.svc.consume(f.events[0]);
  const k=[...f.data.keys()].find(k=>k.endsWith(':outcome'));
  const reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).reverse().map(([k,x])=>[k,reorder(x)])):v;
  f.data.set(k,reorder(f.data.get(k)));
  assert.equal((await f.svc.status(scope,rows)).status,'COMPLETED');
  f.data.get(k).summary.scenarios[0].latestMin=999;
  await assert.rejects(f.svc.status(scope,rows));
});
