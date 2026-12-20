import test from 'node:test';
import assert from 'node:assert/strict';
import { createSiteConfigStore, MAX_DRAFT_REVISIONS } from '../src/site-config-store.mjs';
import { diagnoseJiraBindings } from '../src/site-config-diagnostics.mjs';
import { createSiteConfigHandlers } from '../src/site-config-handlers.mjs';

const fixture = () => ({
  version: 1,
  jira: { projectKey:'LAB', fields:{
    jobId:'customfield_20001',plannedStart:'customfield_20002',plannedEnd:'customfield_20003',
    resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'
  }, tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'} },
  jsm:null,confluence:null,assets:null
});
function memoryKvs() {
  const data = new Map();
  return { data, async get(key) { return structuredClone(data.get(key)); },
    async set(key,value,options) {
      assert.equal(options.keyPolicy,'FAIL_IF_EXISTS');
      if(data.has(key)) throw Error('Conflict');
      data.set(key,structuredClone(value));
    } };
}
const req = (payload={}) => ({ context:{accountId:'admin-test'}, payload });
function fakeJira(config=fixture()) {
  const types=['string','datetime','datetime','string','number','number'];
  return {
    async readFields() {
      return Object.values(config.jira.fields).map((id,i)=>({ id,custom:true,schema:{type:types[i]} }));
    },
    async readIssue(key,fieldIds) {
      assert.deepEqual(fieldIds,Object.values(config.jira.fields));
      const job=Object.entries(config.jira.tasks).find(([,value])=>value===key)?.[0];
      const fieldValues=[job,'2026-12-19T00:00:00Z','2026-12-19T01:00:00Z','R-A',90,10];
      return {key,fields:{project:{key:config.jira.projectKey},labels:['cutwitness-demo','cutwitness-maintenance'],
        ...Object.fromEntries(fieldIds.map((id,i)=>[id,fieldValues[i]]))}};
    }
  };
}

test('installations do not share drafts and no implicit demo defaults exist',async()=>{
  const a=createSiteConfigStore(memoryKvs()), b=createSiteConfigStore(memoryKvs());
  assert.deepEqual(await a.load(),{revision:0,state:'UNCONFIGURED',config:null});
  await a.append(fixture(),0);
  assert.equal((await a.load()).revision,1);
  assert.equal((await b.load()).revision,0);
});
test('revision history is immutable and a stale client cannot overwrite',async()=>{
  const kvs=memoryKvs(), store=createSiteConfigStore(kvs);
  const first=fixture();
  await store.append(first,0);
  const second=fixture(); second.jira.tasks.J101='LAB-14';
  await store.append(second,1);
  assert.deepEqual((await store.load()).config,second);
  assert.deepEqual(kvs.data.get('cw:site-config:draft:v1:1').config,first);
  await assert.rejects(store.append(first,1),{code:'SITE_CONFIG_CONFLICT'});
});
test('concurrent writers to the same next revision cannot replace one another',async()=>{
  const kvs=memoryKvs(), store=createSiteConfigStore(kvs);
  const other=fixture(); other.jira.tasks.J101='LAB-22';
  const results=await Promise.allSettled([store.append(fixture(),0),store.append(other,0)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'SITE_CONFIG_CONFLICT');
  assert.equal(kvs.data.size,1);
});
test('identical save does not consume another revision',async()=>{
  const store=createSiteConfigStore(memoryKvs());
  await store.append(fixture(),0);
  assert.equal((await store.append(fixture(),1)).revision,1);
});
test('corrupt saved data is not replaced or used',async()=>{
  const kvs=memoryKvs(), store=createSiteConfigStore(kvs);
  kvs.data.set('cw:site-config:draft:v1:1',{revision:1,state:'DRAFT',config:{}});
  await assert.rejects(store.load(),{code:'SITE_CONFIG_CORRUPT'});
});
test('revision cap fails closed rather than discarding old data',async()=>{
  const kvs=memoryKvs(), store=createSiteConfigStore(kvs);
  for(let i=1;i<=MAX_DRAFT_REVISIONS;i++){
    const config=fixture();config.jira.tasks.J101='LAB-'+(100+i);
    await store.append(config,i-1);
  }
  assert.equal((await store.load()).revision,MAX_DRAFT_REVISIONS);
  await assert.rejects(store.append(fixture(),MAX_DRAFT_REVISIONS),{code:'SITE_CONFIG_LIMIT'});
  assert.equal(kvs.data.size,MAX_DRAFT_REVISIONS);
});
test('Jira diagnostic validates six field types and three exact synthetic jobs',async()=>{
  const config=fixture();
  config.assets={schemaId:'16',objectTypeId:'17'};
  const result=await diagnoseJiraBindings(config,fakeJira(config));
  assert.equal(result.jiraReady,true);
  assert.equal(result.checks.length,9);
  assert.equal(result.optional.assets,'NOT_VERIFIED');
  assert.equal(result.optional.jsm,'DISABLED');
  assert.equal(result.activationReady,false);
});
test('wrong field type and missing field fail diagnostics',async()=>{
  const config=fixture(), jira=fakeJira(config);
  const fields=await jira.readFields();
  fields[1].schema.type='string'; fields.pop();
  jira.readFields=async()=>fields;
  const result=await diagnoseJiraBindings(config,jira);
  assert.equal(result.jiraReady,false);
  assert.ok(result.checks.some(c=>c.id==='jira.field.plannedStart'&&c.status==='FAIL'));
  assert.ok(result.checks.some(c=>c.id==='jira.field.delayCost'&&c.status==='FAIL'));
});
test('Jira permission errors never count as positive diagnostics',async()=>{
  const config=fixture(), jira=fakeJira(config);
  jira.readFields=async()=>{throw Error('private details');};
  jira.readIssue=async()=>{throw Error('forbidden');};
  const result=await diagnoseJiraBindings(config,jira);
  assert.equal(result.jiraReady,false);
  assert.ok(result.checks.every(c=>c.status==='FAIL'));
  assert.ok(!JSON.stringify(result).includes('private details'));
});
test('wrong label, job identity, project, invalid window or cost rejects record',async()=>{
  for (const mutate of [
    x=>x.fields.labels=[], x=>x.fields.customfield_20001='J999',
    x=>x.fields.project.key='OTHER', x=>x.fields.customfield_20003='2025-01-01T00:00:00Z',
    x=>x.fields.customfield_20006=-1
  ]) {
    const config=fixture(), jira=fakeJira(config), read=jira.readIssue;
    jira.readIssue=async(...args)=>{const issue=await read(...args);mutate(issue);return issue;};
    assert.equal((await diagnoseJiraBindings(config,jira)).jiraReady,false);
  }
});
test('untrusted payload admin role cannot bypass server-side check',async()=>{
  const handlers=createSiteConfigHandlers({checkAdmin:async()=>false,
    store:{load:()=>assert.fail(),append:()=>assert.fail()}, diagnose:()=>assert.fail()});
  for(const method of ['load','diagnose','save']){
    assert.equal((await handlers[method](req({isAdmin:true,confirmed:true,config:fixture()}))).error.code,'FORBIDDEN');
  }
});
test('missing actor and permission API failure both deny access',async()=>{
  const handlers=createSiteConfigHandlers({checkAdmin:async()=>{throw Error('details');},
    store:{load:()=>assert.fail()},diagnose:()=>assert.fail()});
  assert.equal((await handlers.load({payload:{accountId:'admin'}})).error.code,'FORBIDDEN');
  assert.equal((await handlers.load(req())).error.code,'PERMISSION_UNAVAILABLE');
});
test('draft save requires confirmation and successful server diagnostic',async()=>{
  const store=createSiteConfigStore(memoryKvs());
  let pass=false, calls=0;
  const handlers=createSiteConfigHandlers({store,checkAdmin:async()=>true,
    diagnose:async()=>{calls++;return {jiraReady:pass,activationReady:false};}});
  const payload={config:fixture(),expectedRevision:0};
  assert.equal((await handlers.save(req(payload))).error.code,'CONFIRMATION_REQUIRED');
  assert.equal(calls,0);
  assert.equal((await handlers.save(req({...payload,confirmed:true,diagnostics:{jiraReady:true}}))).error.code,'JIRA_BINDINGS_INVALID');
  assert.equal((await store.load()).revision,0);
  pass=true;
  const good=await handlers.save(req({...payload,confirmed:true}));
  assert.equal(good.ok,true);assert.equal(good.draft.state,'DRAFT');
  assert.equal((await handlers.load(req())).draft.revision,1);
});
test('unexpected storage error is sanitized',async()=>{
  const handlers=createSiteConfigHandlers({checkAdmin:async()=>true,
    store:{load:async()=>{throw Error('secret internal data');}},diagnose:()=>assert.fail()});
  const result=await handlers.load(req());
  assert.equal(result.error.code,'SITE_CONFIG_UNAVAILABLE');
  assert.ok(!JSON.stringify(result).includes('secret'));
});

test('Forge adapter uses only authenticated GETs and KVS drafts', async t => {
  const { registerHooks } = await import('node:module');
  const kvs = memoryKvs(), config=fixture(), jira=fakeJira(config);
  let admin=false;
  const requests=[];
  globalThis.cwDraftKvs=kvs;
  globalThis.cwDraftRequest=async(path,opts)=>{
    requests.push(path);
    assert.equal(opts.method ?? 'GET','GET');
    if(path==='/rest/api/3/mypermissions?permissions=ADMINISTER') {
      return {ok:true,json:async()=>({permissions:{ADMINISTER:{havePermission:admin}}})};
    }
    if(path==='/rest/api/3/field') return {ok:true,json:jira.readFields};
    const match=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)\?fields=project,labels,(.+)$/);
    assert.ok(match,path);
    return {ok:true,json:()=>jira.readIssue(match[1],match[2].split(','))};
  };
  const hooks=registerHooks({
    resolve(id,ctx,next){
      if(id==='@forge/api')return{shortCircuit:true,url:'mock:cw-draft-api'};
      if(id==='@forge/kvs')return{shortCircuit:true,url:'mock:cw-draft-kvs'};
      return next(id,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:cw-draft-api')return{shortCircuit:true,format:'module',
        source:'export const route=String.raw; export default {asUser:()=>({requestJira:globalThis.cwDraftRequest})};'};
      if(url==='mock:cw-draft-kvs')return{shortCircuit:true,format:'module',source:'export const kvs=globalThis.cwDraftKvs;'};
      return next(url,ctx);
    }
  });
  t.after(()=>{delete globalThis.cwDraftKvs;delete globalThis.cwDraftRequest;});
  let resolver;
  try {resolver=await import('../src/site-config-resolver.js');}
  finally {hooks.deregister();}
  const input=req({confirmed:true,config,expectedRevision:0});
  assert.equal((await resolver.saveSiteConfigDraft(input)).error.code,'FORBIDDEN');
  assert.equal(kvs.data.size,0);
  admin=true;
  const check=await resolver.diagnoseSiteConfigDraft(input);
  assert.equal(check.diagnostics.jiraReady,true);
  const saved=await resolver.saveSiteConfigDraft(input);
  assert.equal(saved.ok,true);
  assert.equal(saved.draft.revision,1);
  assert.equal((await resolver.loadSiteConfigDraft(req())).draft.state,'DRAFT');
  assert.ok(requests.includes('/rest/api/3/field'));
});
