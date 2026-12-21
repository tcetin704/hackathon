import test from 'node:test';
import assert from 'node:assert/strict';
import demoInput from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import { analyzeMaintenance } from '../src/engine/index.ts';
import { createConfiguredJiraActions, sandboxWritesAllowed } from '../src/site-config-jira-actions.mjs';

const config={version:1,jira:{projectKey:'LAB',fields:{
  jobId:'customfield_20001',plannedStart:'customfield_20002',plannedEnd:'customfield_20003',
  resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'
},tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},jsm:null,confluence:null,assets:null};
const f=config.jira.fields;
const date=m=>new Date(Date.parse(demoInput.horizonStart)+m*60000).toISOString();
const ctx={accountId:'admin',cloudId:'sandbox',extension:{issue:{key:'LAB-8'}}};
function fixture(){
  const issues=Object.fromEntries(demoInput.jobs.map(j=>{
    const key=config.jira.tasks[j.id];
    return [key,{key,fields:{project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],
      updated:date(0),[f.jobId]:j.id,[f.plannedStart]:date(j.startMin),[f.plannedEnd]:date(j.startMin+j.durationMin),
      [f.resources]:j.affectedResourceIds.join(','),[f.maxDelay]:j.maxDelayMin,[f.delayCost]:j.delayCostPerMin}}];
  }));
  const writes=[],claims=new Set(),links=new Map();
  const state={revision:1,admin:true,enabled:true,ready:true};
  const io={
    readIssue:async key=>structuredClone(issues[key]),
    addComment:async(key,body)=>{writes.push({kind:'comment',key,body});return '100';},
    readRelatesType:async()=> '7',
    findLink:async(key,target)=>links.get(key+':'+target),
    createLink:async(key,target,type)=>{writes.push({kind:'link',key,target,type});links.set(key+':'+target,'101');},
    updateDates:async(key,fields)=>{writes.push({kind:'shift',key,fields});Object.assign(issues[key].fields,fields);}
  };
  const deps={store:{load:async()=>({state:'DRAFT',revision:state.revision,config})},
    checkAdmin:async()=>state.admin,diagnose:async()=>({jiraReady:state.ready}),
    canWrite:()=>state.enabled,claim:async key=>{if(claims.has(key))return false;claims.add(key);return true;},
    io,demoInput,analyze:analyzeMaintenance};
  const handlers=createConfiguredJiraActions(deps);
  const prepare=async(context=ctx)=>handlers.prepare({context,payload:{expectedRevision:1}});
  const execute=async(plan,actionId,extra={},context=ctx)=>handlers.execute({context,
    payload:{expectedRevision:1,fingerprint:plan.fingerprint,actionId,confirmed:true,...extra}});
  return {handlers,prepare,execute,issues,writes,state,io,links,claims,deps};
}
test('sandbox gate requires matching cloud and project and development; legacy project excluded',()=>{
  const env={CW_SANDBOX_CLOUD_ID:'sandbox',CW_SANDBOX_PROJECT_KEY:'LAB'};
  assert.equal(sandboxWritesAllowed(ctx,config,'DEVELOPMENT',env),true);
  for(const [context,c,environment,e] of [[ctx,config,'PRODUCTION',env],[ctx,config,'STAGING',env],
    [{...ctx,cloudId:'other'},config,'DEVELOPMENT',env],[ctx,config,'DEVELOPMENT',{}],
    [ctx,{...config,jira:{...config.jira,projectKey:'CWMAINT'}},'DEVELOPMENT',{...env,CW_SANDBOX_PROJECT_KEY:'CWMAINT'}]])
    assert.equal(sandboxWritesAllowed(context,c,environment,e),false);
});
test('real engine prepares link, comment, and verified shift on mapped issue without writes',async()=>{
  const s=fixture(), r=await s.prepare();
  assert.equal(r.ok,true);assert.equal(r.actionPlan.status,'CONFIRMED_OUTAGE');assert.equal(r.actionPlan.currency,'USD');assert.equal(r.actionPlan.riskSummary.worstOutageMin,60);assert.equal(r.actionPlan.riskSummary.shift.delayMin,75);
  assert.ok(r.actionPlan.actions.some(a=>a.kind==='SHIFT'&&a.target==='LAB-8'&&a.delayMin===75));
  assert.ok(r.actionPlan.actions.some(a=>a.kind==='LINK'));
  assert.equal(s.writes.length,0);
});
test('no writes when disabled or administrator denied',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;s.state.enabled=false;
  assert.equal((await s.execute(p,'comment')).error.code,'WRITES_DISABLED');
  s.state.admin=false;assert.equal((await s.execute(p,'comment')).error.code,'FORBIDDEN');
  assert.equal(s.writes.length,0);assert.equal(s.claims.size,0);
});
test('reject unknown targets, extra fields, absent confirmation, wrong fingerprint or current issue',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  for(const [action,extra,context] of [['link:OTHER-1',{},ctx],['comment',{targetIssueKey:'OTHER-1'},ctx],
    ['comment',{confirmed:false},ctx],['comment',{fingerprint:'0'.repeat(64)},ctx],
    ['comment',{}, {...ctx,extension:{issue:{key:'LAB-4'}}}]]) {
    assert.equal((await s.execute(p,action,extra,context)).ok,false);
  }
  assert.equal(s.writes.length,0);assert.equal(s.claims.size,0);
});
test('stale Jira metadata or draft revision or failed diagnostics stops confirmed write',async()=>{
  for(const mutate of [s=>s.issues['LAB-4'].fields.updated=date(1),s=>s.state.revision=2,s=>s.state.ready=false]){
    const s=fixture(),p=(await s.prepare()).actionPlan;mutate(s);
    assert.equal((await s.execute(p,'comment')).ok,false);assert.equal(s.writes.length,0);
  }
});
test('comment goes only to configured context issue; same action snapshot cannot replay',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  assert.equal((await s.execute(p,'comment')).ok,true);
  assert.equal((await s.execute(p,'comment')).error.code,'ACTION_ALREADY_ATTEMPTED');
  assert.equal(s.writes.length,1);assert.equal(s.writes[0].key,'LAB-8');
  assert.match(JSON.stringify(s.writes[0].body),/No maintenance approval/);
});
test('concurrent same-action attempts are claimed at most once',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  const r=await Promise.all([s.execute(p,'comment'),s.execute(p,'comment')]);
  assert.equal(r.filter(x=>x.ok).length,1);assert.equal(s.writes.length,1);
});
test('shift updates configured field IDs only and verifies resulting dates',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  const action=p.actions.find(a=>a.id==='shift');
  assert.equal((await s.execute(p,'shift')).ok,true);
  assert.deepEqual(Object.keys(s.writes[0].fields),[f.plannedStart,f.plannedEnd]);
  assert.equal(s.writes[0].key,'LAB-8');assert.equal(Date.parse(s.issues['LAB-8'].fields[f.plannedStart]),Date.parse(action.newStart));
});
test('shift not offered on another issue page',async()=>{
  const s=fixture(),r=await s.prepare({...ctx,extension:{issue:{key:'LAB-4'}}});
  assert.equal(r.actionPlan.actions.some(a=>a.kind==='SHIFT'),false);
});
test('existing link is reused, new link uses server-proposed target and verifies',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan,a=p.actions.find(x=>x.kind==='LINK');
  assert.equal((await s.execute(p,a.id)).ok,true);
  assert.deepEqual(s.writes[0],{kind:'link',key:'LAB-8',target:a.target,type:'7'});
  assert.equal((await s.execute(p,a.id)).alreadyLinked,true);
  assert.equal(s.writes.length,1);
});
test('ambiguous write outcome does not leak API errors or allow automatic replay',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  s.io.addComment=async()=>{throw Error('private info');};
  const r=await s.execute(p,'comment');
  assert.equal(r.error.code,'ACTION_OUTCOME_UNKNOWN');assert.ok(!JSON.stringify(r).includes('private info'));
  assert.equal((await s.execute(p,'comment')).error.code,'ACTION_ALREADY_ATTEMPTED');
});
test('failed verification of shift returns unknown instead of reporting success',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;s.io.updateDates=async()=>{};
  assert.equal((await s.execute(p,'shift')).error.code,'ACTION_OUTCOME_UNKNOWN');
});
test('data drift after action claim prevents write',async()=>{
  const s=fixture(),p=(await s.prepare()).actionPlan;
  s.deps.claim=async()=>{s.issues['LAB-4'].fields.updated=date(5);return true;};
  const h=createConfiguredJiraActions(s.deps);
  const r=await h.execute({context:ctx,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId:'comment',confirmed:true}});
  assert.equal(r.error.code,'STALE_INPUT');assert.equal(s.writes.length,0);
});

test('Forge adapter uses asUser, exact dynamic Jira routes and sandbox gate',async t=>{
  const {registerHooks}=await import('node:module');
  const s=fixture(),calls=[],data=new Map([['cw:site-config:draft:v1:1',{state:'DRAFT',revision:1,config}]]);
  const envKeys=['CW_SANDBOX_CLOUD_ID','CW_SANDBOX_PROJECT_KEY'];
  const before=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
  process.env.CW_SANDBOX_CLOUD_ID='sandbox';process.env.CW_SANDBOX_PROJECT_KEY='LAB';
  globalThis.cwActionKvs={get:async key=>data.get(key),set:async(key,v,opt)=>{
    assert.equal(opt.keyPolicy,'FAIL_IF_EXISTS');if(data.has(key))throw Error('exists');data.set(key,v);
  }};
  globalThis.cwActionRequest=async(path,opt)=>{
    calls.push({path,method:opt.method??'GET'});
    const response=(value,status=200)=>({status,ok:status>=200&&status<300,json:async()=>value});
    if(path==='/rest/api/3/mypermissions?permissions=ADMINISTER')return response({permissions:{ADMINISTER:{havePermission:true}}});
    if(path==='/rest/api/3/field')return response(Object.values(f).map((id,i)=>({id,custom:true,schema:{type:['string','datetime','datetime','string','number','number'][i]}})));
    if(path==='/rest/api/3/issueLinkType')return response({issueLinkTypes:[{id:'7',name:'Relates',inward:'relates',outward:'relates'}]});
    if(path==='/rest/api/3/issueLink'){
      assert.equal(opt.method,'POST');const body=JSON.parse(opt.body);
      await s.io.createLink(body.outwardIssue.key,body.inwardIssue.key,body.type.id);return response({},201);
    }
    const match=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)(.*)$/);
    assert.ok(match,path);
    const [,key,tail]=match;
    if(tail==='/comment'){
      assert.equal(opt.method,'POST');return response({id:await s.io.addComment(key,JSON.parse(opt.body).body)},201);
    }
    if(tail===''){
      assert.equal(opt.method,'PUT');await s.io.updateDates(key,JSON.parse(opt.body).fields);return response({},204);
    }
    if(tail==='?fields=issuelinks')return response({key,fields:{issuelinks:[...s.links].filter(([k])=>k.startsWith(key+':')).map(([k,id])=>({id,type:{id:'7'},inwardIssue:{key:k.split(':')[1]}}))}});
    assert.match(tail,/^\?fields=/);return response(await s.io.readIssue(key));
  };
  const hooks=registerHooks({
    resolve(id,ctx,next){
      if(id==='@forge/api')return {shortCircuit:true,url:'mock:cw-actions-api'};
      if(id==='@forge/kvs')return {shortCircuit:true,url:'mock:cw-actions-kvs'};
      if(id==='./engine/index'&&ctx.parentURL.endsWith('/site-config-jira-actions-resolver.js'))return next('./engine/index.ts',ctx);
      if(id==='./shared/fixtures/demo-input.json'&&ctx.parentURL.endsWith('/site-config-jira-actions-resolver.js'))return {shortCircuit:true,url:'mock:cw-actions-fixture'};
      return next(id,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:cw-actions-api')return {shortCircuit:true,format:'module',source:"export const route=String.raw;export const getAppContext=()=>({environmentType:'DEVELOPMENT'});export default {asUser:()=>({requestJira:globalThis.cwActionRequest})};"};
      if(url==='mock:cw-actions-kvs')return {shortCircuit:true,format:'module',source:'export const kvs=globalThis.cwActionKvs;'};
      if(url==='mock:cw-actions-fixture')return {shortCircuit:true,format:'module',source:'export default '+JSON.stringify(demoInput)};
      return next(url,ctx);
    }
  });
  t.after(()=>{for(const k of envKeys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}delete globalThis.cwActionKvs;delete globalThis.cwActionRequest;});
  let resolver;try{resolver=await import('../src/site-config-jira-actions-resolver.js');}finally{hooks.deregister();}
  const plan=(await resolver.prepareConfiguredJiraAction({context:ctx,payload:{expectedRevision:1}})).actionPlan;
  assert.equal(plan.writesEnabled,true);
  for(const actionId of ['comment',plan.actions.find(a=>a.kind==='LINK').id,'shift']){
    const result=await resolver.executeConfiguredJiraAction({context:ctx,payload:{expectedRevision:1,fingerprint:plan.fingerprint,actionId,confirmed:true}});
    assert.equal(result.ok,true,JSON.stringify(result));
  }
  assert.deepEqual(calls.filter(c=>c.method!=='GET'),[
    {path:'/rest/api/3/issue/LAB-8/comment',method:'POST'},
    {path:'/rest/api/3/issueLink',method:'POST'},
    {path:'/rest/api/3/issue/LAB-8',method:'PUT'}]);
  assert.ok(calls.every(c=>!c.path.includes('CWMAINT')));
});

test('confirmed action records minimized attempt metadata and outcome without exposing actor reference',async()=>{
  const s=fixture(),attempts=[],outcomes=[];
  const old=s.deps.claim;
  const h=createConfiguredJiraActions({...s.deps,claim:async(id,m)=>{attempts.push(m);return old(id);},
    auditOutcome:async(id,m)=>outcomes.push(m)});
  const p=(await h.prepare({context:ctx,payload:{expectedRevision:1}})).actionPlan;
  const result=await h.execute({context:ctx,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId:'comment',confirmed:true}});
  assert.equal(result.ok,true);assert.equal(result.auditStatus,'CONFIRMED');
  assert.equal(attempts[0].kind,'COMMENT');assert.equal(attempts[0].issueKey,'LAB-8');
  assert.match(attempts[0].actorRef,/^[a-f0-9]{64}$/);assert.notEqual(attempts[0].actorRef,ctx.accountId);
  assert.equal(outcomes[0].status,'CONFIRMED');assert.ok(!JSON.stringify(result).includes('actorRef'));
});
test('audit storage failure cannot turn successful external write into retryable action',async()=>{
  const s=fixture(),h=createConfiguredJiraActions({...s.deps,auditOutcome:async()=>{throw Error('unavailable');}});
  const p=(await h.prepare({context:ctx,payload:{expectedRevision:1}})).actionPlan;
  const req={context:ctx,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId:'comment',confirmed:true}};
  const r=await h.execute(req);assert.equal(r.ok,true);assert.equal(r.auditStatus,'OUTCOME_RECORD_UNAVAILABLE');
  assert.equal((await h.execute(req)).error.code,'ACTION_ALREADY_ATTEMPTED');assert.equal(s.writes.length,1);
});
test('audit distinguishes stale pre-write and ambiguous write outcomes',async()=>{
  for(const mode of ['stale','unknown']){
    const s=fixture(),outcomes=[];
    if(mode==='stale')s.deps.claim=async()=>{s.issues['LAB-4'].fields.updated=date(8);return true;};
    else s.io.addComment=async()=>{throw Error('lost response');};
    const h=createConfiguredJiraActions({...s.deps,auditOutcome:async(id,m)=>outcomes.push(m)});
    const p=(await h.prepare({context:ctx,payload:{expectedRevision:1}})).actionPlan;
    const r=await h.execute({context:ctx,payload:{expectedRevision:1,fingerprint:p.fingerprint,actionId:'comment',confirmed:true}});
    assert.equal(r.ok,false);assert.equal(outcomes[0].status,mode==='stale'?'NOT_EXECUTED':'OUTCOME_UNKNOWN');
  }
});

test('standard user can prepare read-only preview but all execution is denied',async()=>{
  const s=fixture();s.state.admin=false;
  const p=await s.handlers.prepare({context:{...ctx,accountId:'standard'},payload:{}});
  assert.equal(p.ok,true);assert.equal(p.actionPlan.writesEnabled,false);
  assert.ok(p.actionPlan.actions.every(a=>!a.enabled));
  assert.equal((await s.execute(p.actionPlan,'comment',{}, {...ctx,accountId:'standard'})).error.code,'FORBIDDEN');
  assert.equal(s.writes.length,0);
  assert.equal((await s.handlers.prepare({payload:{}})).error.code,'FORBIDDEN');
});
