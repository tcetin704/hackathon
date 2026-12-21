import test from 'node:test';
import demoFixture from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import assert from 'node:assert/strict';
import { createSiteConfigStore, MAX_DRAFT_REVISIONS } from '../src/site-config-store.mjs';
import { diagnoseJiraBindings } from '../src/site-config-diagnostics.mjs';
import { diagnoseSiteBindings } from '../src/site-config-product-diagnostics.mjs';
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
    diagnose:async()=>{calls++;return {jiraReady:pass,bindingsReady:pass,activationReady:false};}});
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


const workspaceId = 'a2778e1d-939d-581d-c8e2-9d5a59de456b';
function configured() {
  return {...fixture(),jsm:{serviceDeskId:'21',requestTypeId:'111'},
    confluence:{spaceId:'222',parentPageId:'333'},assets:{schemaId:'44',objectTypeId:'55'}};
}
function productFixtures() {
  return {
    requestType:{id:'111',serviceDeskId:'21'},
    requestFields:{requestTypeFields:[{fieldId:'summary',required:true},{fieldId:'description',required:false}]},
    parentPage:{id:'333',spaceId:'222',status:'current'},
    workspaces:{values:[{workspaceId}],isLastPage:true},
    objectType:{id:'55',objectSchemaId:'44',workspaceId,abstractObjectType:false}
  };
}
function fakeProducts(config=configured(),data=productFixtures()) {
  return {...fakeJira(config),readRequestType:async()=>data.requestType,
    readRequestFields:async()=>data.requestFields,readParentPage:async()=>data.parentPage,
    readWorkspaces:async()=>data.workspaces,readObjectType:async(id)=>{assert.equal(id,workspaceId);return data.objectType;}};
}
test('all configured metadata checks pass, but activation stays unavailable',async()=>{
  const result=await diagnoseSiteBindings(configured(),fakeProducts());
  assert.deepEqual(result.optional,{jsm:'PASS',confluence:'PASS',assets:'PASS'});
  assert.equal(result.checks.length,14);
  assert.equal(result.bindingsReady,true);
  assert.equal(result.activationReady,false);
});
test('disabled products do not cause any API call',async()=>{
  const config=fixture();
  const result=await diagnoseSiteBindings(config,fakeJira(config));
  assert.deepEqual(result.optional,{jsm:'DISABLED',confluence:'DISABLED',assets:'DISABLED'});
  assert.equal(result.bindingsReady,true);
});
test('JSM rejects a wrong request type or desk',async()=>{
  for(const field of ['id','serviceDeskId']){
    const data=productFixtures();data.requestType[field]='999';
    const result=await diagnoseSiteBindings(configured(),fakeProducts(configured(),data));
    assert.equal(result.optional.jsm,'FAIL');assert.equal(result.bindingsReady,false);
  }
});
test('JSM rejects missing, duplicate, malformed or unsupported required fields',async()=>{
  for(const fields of [
    [{fieldId:'summary',required:true}],
    [{fieldId:'summary',required:true},{fieldId:'description',required:false},{fieldId:'summary',required:true}],
    [{fieldId:'summary',required:true},{fieldId:'description'}],
    [{fieldId:'summary',required:true},{fieldId:'description',required:false},{fieldId:'customfield_123',required:true}]
  ]){
    const data=productFixtures();data.requestFields.requestTypeFields=fields;
    assert.equal((await diagnoseSiteBindings(configured(),fakeProducts(configured(),data))).optional.jsm,'FAIL');
  }
});
test('Confluence parent must be current and in the configured space',async()=>{
  for(const [key,value] of [['id','999'],['spaceId','999'],['status','trashed']]){
    const data=productFixtures();data.parentPage[key]=value;
    assert.equal((await diagnoseSiteBindings(configured(),fakeProducts(configured(),data))).optional.confluence,'FAIL');
  }
});
test('Assets skips object type lookup if workspace is ambiguous, incomplete or malformed',async()=>{
  for(const data of [{values:[],isLastPage:true},{values:[{workspaceId},{workspaceId}],isLastPage:true},
    {values:[{workspaceId}],isLastPage:false},{values:[{workspaceId:'../unsafe'}],isLastPage:true}]){
    const adapters=fakeProducts();adapters.readWorkspaces=async()=>data;
    let calls=0;adapters.readObjectType=async()=>{calls++;};
    const result=await diagnoseSiteBindings(configured(),adapters);
    assert.equal(result.optional.assets,'FAIL');assert.equal(calls,0);
  }
});
test('Assets rejects wrong ID, schema, workspace or abstract object type',async()=>{
  for(const [key,value] of [['id','99'],['objectSchemaId','99'],['workspaceId','other'],['abstractObjectType',true]]){
    const data=productFixtures();data.objectType[key]=value;
    assert.equal((await diagnoseSiteBindings(configured(),fakeProducts(configured(),data))).optional.assets,'FAIL');
  }
});
test('product read errors are sanitized and a failing product prevents saving',async()=>{
  const config=configured(), adapters=fakeProducts();
  adapters.readParentPage=async()=>{throw Error('private API error');};
  const store=createSiteConfigStore(memoryKvs());
  const handlers=createSiteConfigHandlers({store,checkAdmin:async()=>true,diagnose:c=>diagnoseSiteBindings(c,adapters)});
  const result=await handlers.save(req({config,confirmed:true,expectedRevision:0,diagnostics:{bindingsReady:true}}));
  assert.equal(result.error.code,'PRODUCT_BINDINGS_INVALID');
  assert.equal(result.diagnostics.optional.confluence,'FAIL');
  assert.ok(!JSON.stringify(result).includes('private API error'));
  assert.equal((await store.load()).revision,0);
});
test('Jira failure still prevents saving even if all optional products pass',async()=>{
  const adapters=fakeProducts();adapters.readFields=async()=>[];
  const result=await diagnoseSiteBindings(configured(),adapters);
  assert.equal(result.jiraReady,false);
  assert.equal(result.bindingsReady,false);
  assert.deepEqual(result.optional,{jsm:'PASS',confluence:'PASS',assets:'PASS'});
});

test('Forge adapter uses only authenticated GETs and KVS drafts', async t => {
  const { registerHooks } = await import('node:module');
  const kvs = memoryKvs(), config=configured(), jira=fakeJira(config);
  const products=productFixtures();
  let admin=false,baseUrl='https://one-atlas-w8t8a.atlassian.net';
  const requests=[];
  globalThis.cwDraftKvs=kvs;
  globalThis.cwDraftRequest=async(path,opts)=>{
    requests.push(path);
    assert.equal(opts.method ?? 'GET','GET');
    if(path==='/rest/api/3/mypermissions?permissions=ADMINISTER') {
      return {ok:true,json:async()=>({permissions:{ADMINISTER:{havePermission:admin}}})};
    }
    if(path==='/rest/api/2/serverInfo')return {ok:true,json:async()=>({baseUrl})};
    if(path==='/rest/api/3/field') return {ok:true,json:jira.readFields};
    const lookup={
      '/rest/servicedeskapi/servicedesk/21/requesttype/111':products.requestType,
      '/rest/servicedeskapi/servicedesk/21/requesttype/111/field':products.requestFields,
      '/rest/servicedeskapi/assets/workspace':products.workspaces,
      ['/jsm/assets/workspace/'+workspaceId+'/v1/objecttype/55']:products.objectType
    };
    if(Object.hasOwn(lookup,path)) return {ok:true,json:async()=>lookup[path]};
    const previewMatch=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)\?fields=(.+),project,labels,updated$/);
    if(previewMatch){
      const [_,key,ids]=previewMatch;
      const f=config.jira.fields;
      assert.deepEqual(ids.split(','),Object.values(f));
      const job=demoFixture.jobs.find(j=>config.jira.tasks[j.id]===key);
      assert.ok(job);
      const date=min=>new Date(Date.parse(demoFixture.horizonStart)+min*60000).toISOString();
      return {ok:true,json:async()=>({key,fields:{project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],updated:date(0),
        [f.jobId]:job.id,[f.plannedStart]:date(job.startMin),[f.plannedEnd]:date(job.startMin+job.durationMin),
        [f.resources]:job.affectedResourceIds.join(','),[f.maxDelay]:job.maxDelayMin,[f.delayCost]:job.delayCostPerMin}})};
    }
    const match=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)\?fields=project,labels,(.+)$/);
    assert.ok(match,path);
    return {ok:true,json:()=>jira.readIssue(match[1],match[2].split(','))};
  };
  globalThis.cwDraftConfluence=async(path,opts)=>{
    requests.push(path);
    assert.equal(path,'/wiki/api/v2/pages/333');
    assert.equal(opts.method ?? 'GET','GET');
    return {ok:true,json:async()=>products.parentPage};
  };
  const hooks=registerHooks({
    resolve(id,ctx,next){
      if(id==='./engine/index' && ctx.parentURL.endsWith('/site-config-resolver.js'))return next('./engine/index.ts',ctx);
      if(id==='./shared/fixtures/demo-input.json' && ctx.parentURL.endsWith('/site-config-resolver.js'))return {shortCircuit:true,url:'mock:cw-draft-fixture'};
      if(id==='@forge/api')return{shortCircuit:true,url:'mock:cw-draft-api'};
      if(id==='@forge/kvs')return{shortCircuit:true,url:'mock:cw-draft-kvs'};
      return next(id,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:cw-draft-fixture')return{shortCircuit:true,format:'module',source:'export default '+JSON.stringify(demoFixture)};
      if(url==='mock:cw-draft-api')return{shortCircuit:true,format:'module',
        source:'export const route=String.raw; export default {asUser:()=>({requestJira:globalThis.cwDraftRequest,requestConfluence:globalThis.cwDraftConfluence})};'};
      if(url==='mock:cw-draft-kvs')return{shortCircuit:true,format:'module',source:'export const kvs=globalThis.cwDraftKvs;'};
      return next(url,ctx);
    }
  });
  t.after(()=>{delete globalThis.cwDraftKvs;delete globalThis.cwDraftRequest;delete globalThis.cwDraftConfluence;});
  let resolver;
  try {resolver=await import('../src/site-config-resolver.js');}
  finally {hooks.deregister();}
  const input=req({confirmed:true,config,expectedRevision:0});
  assert.equal((await resolver.saveSiteConfigDraft(input)).error.code,'FORBIDDEN');
  assert.equal(kvs.data.size,0);
  admin=true;
  const check=await resolver.diagnoseSiteConfigDraft(input);
  assert.equal(check.diagnostics.jiraReady,true);
  assert.equal(check.diagnostics.bindingsReady,true);
  assert.deepEqual(check.diagnostics.optional,{jsm:'PASS',confluence:'PASS',assets:'PASS'});
  assert.equal((await resolver.saveSiteConfigDraft(input)).error.code,'SITE_SAVE_DISABLED');
  assert.equal(kvs.data.size,0);
  baseUrl='https://independent-lab.atlassian.net';
  const saved=await resolver.saveSiteConfigDraft(input);
  assert.equal(saved.ok,true);
  assert.equal(saved.draft.revision,1);
  assert.equal((await resolver.loadSiteConfigDraft(req())).draft.state,'DRAFT');
  const preview=await resolver.previewSiteConfigDraft({context:{accountId:'admin-test',extension:{issue:{key:'LAB-4'}}},payload:{expectedRevision:1}});
  assert.equal(preview.ok,true);assert.equal(preview.source,'SITE_CONFIG_PREVIEW');
  assert.deepEqual(preview.preview.scenarioResults.map(s=>s.outageMin),[15,60]);
  assert.equal(kvs.data.size,1);
  assert.ok(requests.every(path=>!path.includes('CWMAINT')));
  assert.ok(requests.includes('/rest/api/3/field'));
  assert.ok(requests.includes('/wiki/api/v2/pages/333'));
  assert.ok(requests.includes('/jsm/assets/workspace/'+workspaceId+'/v1/objecttype/55'));
});

test('standard user current read is scoped to mapped issue and does not expose draft',async()=>{
  const store=createSiteConfigStore(memoryKvs());await store.append(fixture(),0);
  let permitted=true, seen=[];
  const handlers=createSiteConfigHandlers({store,checkAdmin:async()=>false,diagnose:()=>assert.fail(),preview:async(config,key)=>{
    seen.push(key);return permitted?{ok:true,status:'CONFIRMED_OUTAGE'}:{ok:false,error:{code:'READ_DENIED'}};
  }});
  const request={context:{accountId:'standard',extension:{issue:{key:'LAB-4'}}},payload:{}};
  assert.deepEqual(await handlers.current(request),{ok:true,status:'CONFIRMED_OUTAGE',revision:1});
  assert.equal((await handlers.load(request)).error.code,'FORBIDDEN');
  assert.equal((await handlers.current({...request,payload:{issueKey:'LAB-8'}})).ok,false);
  assert.equal((await handlers.current({...request,context:{accountId:'standard',extension:{issue:{key:'OTHER-1'}}}})).ok,false);
  assert.equal((await handlers.current({payload:{}})).error.code,'FORBIDDEN');
  permitted=false;assert.equal((await handlers.current(request)).ok,false);
  assert.deepEqual(seen,['LAB-4','LAB-4']);
});
