import test from 'node:test';
import assert from 'node:assert/strict';
import demoInput from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import {analyzeMaintenance} from '../src/engine/index.ts';
import {createConfiguredJiraActions,buildConfiguredActionPlan} from '../src/site-config-jira-actions.mjs';
import {createConfiguredProductOperations,productWriteAllowed,configuredProductActions} from '../src/site-config-product-actions.mjs';
const workspace='a2778e1d-939d-581d-c8e2-9d5a59de456b';
const config={version:1,jira:{projectKey:'LAB',fields:{
  jobId:'customfield_20001',plannedStart:'customfield_20002',plannedEnd:'customfield_20003',
  resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'
},tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},
jsm:{serviceDeskId:'21',requestTypeId:'111'},confluence:{spaceId:'222',parentPageId:'333'},assets:{schemaId:'44',objectTypeId:'55'}};
const f=config.jira.fields,date=m=>new Date(Date.parse(demoInput.horizonStart)+m*60000).toISOString();
const context={accountId:'admin',cloudId:'sandbox',extension:{issue:{key:'LAB-4'}}};
function fixture(){
  const draft={state:'DRAFT',revision:1,config:structuredClone(config)};
  const issues=Object.fromEntries(demoInput.jobs.map((j,i)=>{const key=config.jira.tasks[j.id];return [key,{key,id:String(i+1),fields:{
    project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],updated:date(0),
    [f.jobId]:j.id,[f.plannedStart]:date(j.startMin),[f.plannedEnd]:date(j.startMin+j.durationMin),
    [f.resources]:j.affectedResourceIds.join(','),[f.maxDelay]:j.maxDelayMin,[f.delayCost]:j.delayCostPerMin}}];}));
  const state={optional:{jsm:'PASS',confluence:'PASS',assets:'PASS'},enabled:true};
  const writes=[],claims=new Set(),links=new Set();
  let page;
  const data={values:['R-A','R-B','R-C'].map((label,i)=>({id:String(i+1),objectKey:'LABNET-'+(i+1),label,objectType:{id:'55'},workspaceId:workspace})),isLast:true,total:3};
  const io={
    readIssue:async k=>structuredClone(issues[k]),
    createRequest:async body=>{writes.push({kind:'jsm',body});return {issueKey:'LABHELP-17'};},
    readRequest:async key=>({issueKey:key,issueId:'777',serviceDeskId:'21',requestTypeId:'111'}),
    readRelatesType:async()=> '7',findLink:async(k,v)=>links.has(k+':'+v)?'8':null,
    createLink:async(k,v)=>{writes.push({kind:'link',k,v});links.add(k+':'+v);},
    createPage:async body=>{writes.push({kind:'page',body});page={...body,id:'900',body:{storage:{value:body.body.value}}};return {id:'900'};},
    readPage:async()=>page,
    readWorkspaces:async()=>({values:[{workspaceId:workspace}],isLastPage:true}),
    readObjectType:async()=>({id:'55',workspaceId:workspace,objectSchemaId:'44',abstractObjectType:false}),
    queryAssets:async(w,aql)=>{assert.equal(w,workspace);assert.equal(aql,'objectSchemaId = 44 AND objectTypeId = 55');return data;}
  };
  const products=createConfiguredProductOperations(io);
  const deps={store:{load:async()=>structuredClone(draft)},checkAdmin:async()=>true,
    diagnose:async()=>({jiraReady:true,optional:state.optional}),canWrite:()=>state.enabled,
    claim:async k=>{if(claims.has(k))return false;claims.add(k);return true;},io,products,demoInput,analyze:analyzeMaintenance};
  const h=createConfiguredJiraActions(deps);
  return {draft,issues,io,data,writes,claims,state,deps,products,
    prepare:async()=> (await h.prepare({context,payload:{expectedRevision:1}})).actionPlan,
    execute:(p,actionId,extra={})=>h.execute({context,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId,confirmed:true,...extra}})};
}
test('product write gate requires exact matching desk/type and space/parent',()=>{
  const env={CW_SANDBOX_JSM_DESK_ID:'21',CW_SANDBOX_JSM_REQUEST_TYPE_ID:'111',CW_SANDBOX_CONFLUENCE_SPACE_ID:'222',CW_SANDBOX_CONFLUENCE_PARENT_ID:'333'};
  assert.equal(productWriteAllowed(config,'JSM',env),true);
  assert.equal(productWriteAllowed(config,'CONFLUENCE',env),true);
  assert.equal(productWriteAllowed(config,'JSM',{...env,CW_SANDBOX_JSM_REQUEST_TYPE_ID:'2'}),false);
  assert.equal(productWriteAllowed(config,'CONFLUENCE',{...env,CW_SANDBOX_CONFLUENCE_PARENT_ID:'2'}),false);
});
test('plan includes all configured products; failed or disabled metadata excludes action',async()=>{
  const s=fixture();let p=await s.prepare();
  for(const id of ['jsm','confluence','assets'])assert.ok(p.actions.some(a=>a.id===id));
  s.state.optional.jsm='FAIL';s.draft.config.assets=null;p=await s.prepare();
  assert.ok(!p.actions.some(a=>['jsm','assets'].includes(a.id)));
});
test('JSM sends configured IDs, verifies and links returned request; no duplicate across new snapshot',async()=>{
  const s=fixture(),p=await s.prepare(),r=await s.execute(p,'jsm');
  assert.deepEqual(r,{ok:true,kind:'JSM',requestKey:'LABHELP-17',linked:true});
  assert.equal(s.writes[0].body.serviceDeskId,'21');assert.equal(s.writes[0].body.requestTypeId,'111');
  assert.equal(s.writes[1].v,'LABHELP-17');
  s.issues['LAB-4'].fields.updated=date(1);
  assert.equal((await s.execute(await s.prepare(),'jsm')).error.code,'ACTION_ALREADY_ATTEMPTED');
  assert.equal(s.writes.filter(w=>w.kind==='jsm').length,1);
});
test('JSM unexpected request destination never creates a link',async()=>{
  const s=fixture();s.io.readRequest=async key=>({issueKey:key,serviceDeskId:'99',requestTypeId:'111'});
  assert.equal((await s.execute(await s.prepare(),'jsm')).error.code,'ACTION_OUTCOME_UNKNOWN');
  assert.equal(s.writes.length,1);
});
test('JSM partial link failure preserves created-request outcome',async()=>{
  const s=fixture();s.io.createLink=async()=>{throw Error('forbidden');};
  const r=await s.execute(await s.prepare(),'jsm');assert.equal(r.ok,true);assert.equal(r.linked,false);
});
test('Confluence creates and verifies configured parent/space with model-only content',async()=>{
  const s=fixture(),p=await s.prepare(),r=await s.execute(p,'confluence');
  assert.deepEqual(r,{ok:true,kind:'CONFLUENCE',pageId:'900'});
  const body=s.writes[0].body;assert.equal(body.spaceId,'222');assert.equal(body.parentId,'333');
  assert.match(body.body.value,/Synthetic demonstration/);assert.ok(body.body.value.includes(p.fingerprint));
  assert.equal((await s.execute(p,'confluence')).error.code,'ACTION_ALREADY_ATTEMPTED');
});
test('Confluence rejects wrong verified parent and no implicit retry',async()=>{
  const s=fixture(),read=s.io.readPage;s.io.readPage=async(...args)=>({...await read(...args),parentId:'999'});
  const p=await s.prepare();assert.equal((await s.execute(p,'confluence')).error.code,'ACTION_OUTCOME_UNKNOWN');
  assert.equal((await s.execute(p,'confluence')).error.code,'ACTION_ALREADY_ATTEMPTED');
});
test('Assets remains available when writes disabled, returns only relevant counts, never claims',async()=>{
  const s=fixture();s.state.enabled=false;const p=await s.prepare();
  const r=await s.execute(p,'assets');assert.equal(r.ok,true);assert.equal(r.status,'MATCHED');
  assert.equal(r.checks.length,3);assert.equal(s.writes.length,0);assert.equal(s.claims.size,0);
  assert.equal(p.actions.find(a=>a.id==='assets').enabled,true);
  assert.equal((await s.execute(p,'jsm')).error.code,'WRITES_DISABLED');
});
test('Assets identifies missing/ambiguous labels without exposing unrelated records',async()=>{
  const s=fixture();s.data.values[2].label='R-A';
  const r=await s.execute(await s.prepare(),'assets');
  assert.equal(r.status,'ISSUES_FOUND');assert.deepEqual(r.checks.map(c=>c.status),['AMBIGUOUS','MATCHED','MISSING']);
});
test('Assets refuses incomplete/contradictory inventories or incorrect type',async()=>{
  for(const edit of [s=>{s.data.isLast=false;},s=>{s.data.total=5;},s=>{s.data.values[0].objectType.id='99';},
    s=>{s.io.readWorkspaces=async()=>({values:[],isLastPage:true});}]){
    const s=fixture();edit(s);assert.equal((await s.execute(await s.prepare(),'assets')).ok,false);
  }
});
test('metadata drift or arbitrary destination payload blocks writes',async()=>{
  const s=fixture(),p=await s.prepare();
  assert.equal((await s.execute(p,'jsm',{serviceDeskId:'999'})).ok,false);
  s.state.optional.jsm='FAIL';assert.equal((await s.execute(p,'jsm')).ok,false);assert.equal(s.writes.length,0);
});
test('safe model does not offer a verification request',async()=>{
  const s=fixture();const p=await buildConfiguredActionPlan(s.draft,'LAB-4',{readIssue:s.io.readIssue,demoInput,analyze:analyzeMaintenance});
  p.result.status='SAFE_IN_MODEL';assert.ok(!configuredProductActions(p,s.state.optional).some(a=>a.id==='jsm'));
});
test('Forge adapter routes configured JSM/Confluence/Assets using asUser and no legacy destinations',async t=>{
  const {registerHooks}=await import('node:module');
  const s=fixture(),calls=[],rows=new Map([['cw:site-config:draft:v1:1',s.draft]]);
  const env={CW_SANDBOX_CLOUD_ID:'sandbox',CW_SANDBOX_PROJECT_KEY:'LAB',CW_SANDBOX_JSM_DESK_ID:'21',
    CW_SANDBOX_JSM_REQUEST_TYPE_ID:'111',CW_SANDBOX_CONFLUENCE_SPACE_ID:'222',CW_SANDBOX_CONFLUENCE_PARENT_ID:'333'};
  const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
  const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
  globalThis.cwProductKvs={get:async k=>rows.get(k),set:async(k,v,opt)=>{assert.equal(opt.keyPolicy,'FAIL_IF_EXISTS');if(rows.has(k))throw Error('exists');rows.set(k,v);}};
  globalThis.cwProductJira=async(path,opt)=>{
    calls.push(['jira',path,opt.method??'GET']);
    if(path==='/rest/api/3/mypermissions?permissions=ADMINISTER')return response({permissions:{ADMINISTER:{havePermission:true}}});
    if(path==='/rest/api/3/field')return response(Object.values(f).map((id,i)=>({id,custom:true,schema:{type:['string','datetime','datetime','string','number','number'][i]}})));
    if(path==='/rest/servicedeskapi/servicedesk/21/requesttype/111')return response({id:'111',serviceDeskId:'21'});
    if(path==='/rest/servicedeskapi/servicedesk/21/requesttype/111/field')return response({requestTypeFields:[{fieldId:'summary',required:true},{fieldId:'description',required:true}]});
    if(path==='/rest/servicedeskapi/assets/workspace')return response(await s.io.readWorkspaces());
    if(path==='/jsm/assets/workspace/'+workspace+'/v1/objecttype/55')return response(await s.io.readObjectType());
    if(path==='/jsm/assets/workspace/'+workspace+'/v1/object/aql?startAt=0&maxResults=50&includeAttributes=false'){
      assert.equal(opt.method,'POST');return response(await s.io.queryAssets(workspace,JSON.parse(opt.body).qlQuery));
    }
    if(path==='/rest/servicedeskapi/request'){assert.equal(opt.method,'POST');return response(await s.io.createRequest(JSON.parse(opt.body)),201);}
    if(path==='/rest/servicedeskapi/request/LABHELP-17')return response(await s.io.readRequest('LABHELP-17'));
    if(path==='/rest/api/3/issueLinkType')return response({issueLinkTypes:[{id:'7',name:'Relates',inward:'relates',outward:'relates'}]});
    if(path==='/rest/api/3/issueLink'){const b=JSON.parse(opt.body);await s.io.createLink(b.outwardIssue.key,b.inwardIssue.key);return response({},201);}
    const match=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)\?fields=(.*)$/);
    assert.ok(match,path);
    if(match[2]==='issuelinks'){const linked=await s.io.findLink(match[1],'LABHELP-17');return response({key:match[1],fields:{issuelinks:linked?[{id:linked,type:{id:'7'},inwardIssue:{key:'LABHELP-17'}}]:[]}});}
    return response(await s.io.readIssue(match[1]));
  };
  globalThis.cwProductConfluence=async(path,opt)=>{
    calls.push(['confluence',path,opt.method??'GET']);
    if(path==='/wiki/api/v2/pages/333')return response({id:'333',spaceId:'222',status:'current'});
    if(path==='/wiki/api/v2/pages'){assert.equal(opt.method,'POST');return response(await s.io.createPage(JSON.parse(opt.body)),201);}
    assert.equal(path,'/wiki/api/v2/pages/900?body-format=storage');return response(await s.io.readPage());
  };
  const hooks=registerHooks({
    resolve(name,ctx,next){
      if(name==='@forge/api')return {shortCircuit:true,url:'mock:cw-prod-api'};
      if(name==='@forge/kvs')return {shortCircuit:true,url:'mock:cw-prod-kvs'};
      if(name==='./engine/index'&&ctx.parentURL.endsWith('/site-config-jira-actions-resolver.js'))return next('./engine/index.ts',ctx);
      if(name==='./shared/fixtures/demo-input.json'&&ctx.parentURL.endsWith('/site-config-jira-actions-resolver.js'))return {shortCircuit:true,url:'mock:cw-prod-fixture'};
      return next(name,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:cw-prod-api')return {shortCircuit:true,format:'module',source:"export const route=String.raw;export const getAppContext=()=>({environmentType:'DEVELOPMENT'});export default {asUser:()=>({requestJira:globalThis.cwProductJira,requestConfluence:globalThis.cwProductConfluence})};"};
      if(url==='mock:cw-prod-kvs')return {shortCircuit:true,format:'module',source:'export const kvs=globalThis.cwProductKvs;'};
      if(url==='mock:cw-prod-fixture')return {shortCircuit:true,format:'module',source:'export default '+JSON.stringify(demoInput)};
      return next(url,ctx);
    }
  });
  t.after(()=>{for(const k of Object.keys(env)){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}
    delete globalThis.cwProductKvs;delete globalThis.cwProductJira;delete globalThis.cwProductConfluence;});
  let resolver;try{resolver=await import('../src/site-config-jira-actions-resolver.js');}finally{hooks.deregister();}
  const p=(await resolver.prepareConfiguredJiraAction({context,payload:{expectedRevision:1}})).actionPlan;
  for(const actionId of ['jsm','confluence','assets']){
    const r=await resolver.executeConfiguredJiraAction({context,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId,confirmed:true}});
    assert.equal(r.ok,true,JSON.stringify(r));
  }
  assert.deepEqual(calls.filter(c=>c[2]==='POST').map(c=>c.slice(0,2)),[
    ['jira','/rest/servicedeskapi/request'],['jira','/rest/api/3/issueLink'],
    ['confluence','/wiki/api/v2/pages'],['jira','/jsm/assets/workspace/'+workspace+'/v1/object/aql?startAt=0&maxResults=50&includeAttributes=false']]);
  assert.ok(calls.every(c=>!c[1].includes('CWMAINT')));
});


test('verified JSM provenance captured only after destination verification; failure does not recreate request',async()=>{
  const s=fixture(),records=[];
  s.io.recordVerification=async(p,r)=>{records.push([p.issueKey,r.issueId]);};
  const r=await s.execute(await s.prepare(),'jsm');
  assert.equal(r.ok,true);assert.deepEqual(records,[['LAB-4','777']]);
  const other=fixture();other.io.recordVerification=async()=>{throw Error('unavailable');};
  const outcome=await other.execute(await other.prepare(),'jsm');
  assert.equal(outcome.ok,true);assert.equal(outcome.verificationGraphStatus,'PROVENANCE_UNAVAILABLE');
  assert.equal(other.writes.filter(w=>w.kind==='jsm').length,1);
});
