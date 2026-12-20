import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import demoInput from '../src/shared/fixtures/demo-input.json' with {type:'json'};
import {analyzeMaintenance} from '../src/engine/index.ts';
import {createSiteAgentService,configuredCloudId} from '../src/site-config-agent.mjs';
const cloud='a2778e1d-939d-581d-c8e2-9d5a59de456b', other='b2778e1d-939d-581d-c8e2-9d5a59de456b';
const config={version:1,jira:{projectKey:'LAB',fields:{
  jobId:'customfield_20001',plannedStart:'customfield_20002',plannedEnd:'customfield_20003',
  resources:'customfield_20004',maxDelay:'customfield_20005',delayCost:'customfield_20006'
},tasks:{J101:'LAB-4',J102:'LAB-8',J103:'LAB-9'}},jsm:null,confluence:null,assets:null};
const f=config.jira.fields,date=m=>new Date(Date.parse(demoInput.horizonStart)+m*60000).toISOString();
const ari=id=>'ari:cloud:jira:'+cloud+':issue/'+id;
function fixture(){
  const state={draft:{state:'DRAFT',revision:1,config},admin:true,ready:true};
  const issues=Object.fromEntries(demoInput.jobs.map((j,i)=>{const key=config.jira.tasks[j.id];return [key,{
    id:String(i+1),key,fields:{project:{key:'LAB'},labels:['cutwitness-demo','cutwitness-maintenance'],updated:date(0),
    [f.jobId]:j.id,[f.plannedStart]:date(j.startMin),[f.plannedEnd]:date(j.startMin+j.durationMin),
    [f.resources]:j.affectedResourceIds.join(','),[f.maxDelay]:j.maxDelayMin,[f.delayCost]:j.delayCostPerMin,issuelinks:[]}}];}));
  issues['LAB-4'].fields.issuelinks=[{outwardIssue:{key:'LAB-8',id:'2',fields:{summary:'private prompt injection'}},type:{outward:'relates to'}},
    {outwardIssue:{key:'OTHER-1',id:'8'},type:{outward:'relates to'}}];
  const reads=[],legacyCalls=[];
  const graph={data:{source:[{id:ari('1'),data:{id:ari('1'),key:'LAB-4'}}],
    related:{edges:[{node:{id:ari('2'),key:'LAB-8'}},{node:{id:ari('8'),key:'OTHER-1'}}],pageInfo:{hasNextPage:false}}}};
  const io={readIssue:async k=>{reads.push(k);return structuredClone(issues[k]);},
    readGraphIssue:async k=>structuredClone(issues[k]),queryGraph:async(q,v)=>{assert.equal(v.issueAri,ari('1'));return graph;},
    cloudId:ctx=>configuredCloudId([{cloudId:cloud}],ctx)};
  const deps={store:{load:async()=>structuredClone(state.draft)},checkAdmin:async()=>state.admin,
    diagnose:async()=>({jiraReady:state.ready}),io,demoInput,analyze:analyzeMaintenance,
    legacy:async(kind,payload)=>{legacyCalls.push([kind,payload]);return {ok:true,legacy:true};}};
  const run=createSiteAgentService(deps);
  return {state,issues,io,graph,reads,legacyCalls,deps,run:(kind,payload={issueKey:'LAB-4'},ctx={cloudId:cloud})=>run(kind,payload,ctx)};
}
test('configured risk uses real engine and mapped keys without write fingerprints or raw config',async()=>{
  const s=fixture(),r=await s.run('risk');
  assert.equal(r.ok,true);assert.equal(r.source,'CONFIGURED_AGENT_PREVIEW');assert.equal(r.readOnly,true);
  assert.equal(r.status,'CONFIRMED_OUTAGE');assert.deepEqual(r.scenarioResults.map(x=>x.outageMin),[15,60]);
  assert.deepEqual(s.reads.sort(),['LAB-4','LAB-8','LAB-9']);
  for(const k of ['analysisFingerprint','fingerprint','actionPlan','scheduleProposal','config'])assert.ok(!(k in r));
  assert.ok(!JSON.stringify(r).includes('customfield_'));assert.equal(s.legacyCalls.length,0);
});
test('configured evidence returns modeled cost, question and warning only',async()=>{
  const s=fixture(),r=await s.run('evidence');
  assert.equal(r.ok,true);assert.equal(r.verificationCost,250);assert.equal(r.modeledDelayCost,750);
  assert.equal(r.evidenceQuestion.evidenceId,'E-001');assert.equal(r.recommendedShift.delayMin,75);
  assert.ok(!('fingerprint' in r));assert.ok(!('maintenanceJobs' in r));
});
test('non-admin, wrong keys, failed metadata and unreadable job fail closed without legacy fallback',async()=>{
  for(const [mutate,payload] of [[s=>s.state.admin=false,{issueKey:'LAB-4'}],[s=>{}, {issueKey:'CWMAINT-1'}],
    [s=>s.state.ready=false,{issueKey:'LAB-4'}],[s=>delete s.issues['LAB-8'],{issueKey:'LAB-4'}]]){
    const s=fixture();mutate(s);assert.equal((await s.run('risk',payload)).ok,false);assert.equal(s.legacyCalls.length,0);
  }
});
test('storage failures do not fall back to original demo; unconfigured installation preserves exact demo only',async()=>{
  const s=fixture();s.state.draft={state:'UNCONFIGURED',revision:0,config:null};
  assert.equal((await s.run('risk',{issueKey:'CWMAINT-1'})).legacy,true);
  assert.equal((await s.run('risk',{issueKey:'LAB-4'})).error.code,'SITE_CONFIG_REQUIRED');
  s.deps.store.load=async()=>{throw Error('private error');};
  assert.equal((await s.run('risk',{issueKey:'CWMAINT-1'})).error.code,'AGENT_READ_UNAVAILABLE');
  assert.equal(s.legacyCalls.length,1);
});
test('changed revision during tool invocation discards outcome',async()=>{
  const s=fixture(),read=s.io.readIssue;s.io.readIssue=async k=>{s.state.draft.revision=2;return read(k);};
  assert.equal((await s.run('risk')).error.code,'STALE_INPUT');
});
test('site identity requires matching trusted installation context',()=>{
  assert.equal(configuredCloudId([{cloudId:cloud}],{}),cloud);
  assert.equal(configuredCloudId([{cloudId:cloud},{cloudId:other}],{cloudId:other}),other);
  assert.equal(configuredCloudId([{cloudId:cloud}],{cloudId:other}),null);
  assert.equal(configuredCloudId([{cloudId:cloud},{cloudId:other}],{}),null);
  assert.equal(configuredCloudId([], {cloudId:cloud}),null);
});
test('configured Graph limits result to three mapped maintenance records; no summaries or raw ARIs',async()=>{
  const s=fixture(),r=await s.run('graph',{issueKey:'LAB-4',context:{cloudId:other}});
  assert.equal(r.ok,true);assert.equal(r.graphStatus,'MATCHED');
  assert.deepEqual(r.jiraLinks.map(l=>l.issueKey),['LAB-8']);assert.deepEqual(r.graphLinks.map(l=>l.issueKey),['LAB-8']);
  const json=JSON.stringify(r);
  for(const v of ['OTHER-1','private prompt injection',cloud,'ari:cloud'])assert.ok(!json.includes(v));
  assert.equal(r.optionalScope,'CONFIGURED_MAINTENANCE_ONLY');
});
test('graph gaps, pagination and API failure never become successful complete match',async()=>{
  const s=fixture();s.graph.data.related.edges=[];assert.equal((await s.run('graph')).graphStatus,'PARTIAL');
  s.graph.data.related.pageInfo.hasNextPage=true;assert.equal((await s.run('graph')).graphStatus,'PARTIAL');
  s.io.queryGraph=async()=>{throw Error('secret');};const r=await s.run('graph');
  assert.equal(r.graphStatus,'UNAVAILABLE');assert.ok(!JSON.stringify(r).includes('secret'));
});
test('graph rejects forged site context and inconsistent Jira linked identity',async()=>{
  const s=fixture();assert.equal((await s.run('graph',{issueKey:'LAB-4'},{cloudId:other})).error.code,'NO_SITE_CONTEXT');
  s.issues['LAB-4'].fields.issuelinks[0].outwardIssue.id='999';
  assert.equal((await s.run('graph')).graphStatus,'PARTIAL');
});
test('actual Forge adapter uses authenticated user GET and graph calls with installation-derived site',async t=>{
  const s=fixture(),calls=[];
  globalThis.cwAgentKvs={get:async k=>k==='cw:site-config:draft:v1:1'?s.state.draft:undefined};
  globalThis.cwAgentRequest=async(path,opt)=>{
    calls.push(path);assert.equal(opt.method??'GET','GET');
    const res=value=>({ok:true,json:async()=>value});
    if(path==='/rest/api/3/mypermissions?permissions=ADMINISTER')return res({permissions:{ADMINISTER:{havePermission:true}}});
    if(path==='/rest/api/3/field')return res(Object.values(f).map((id,i)=>({id,custom:true,schema:{type:['string','datetime','datetime','string','number','number'][i]}})));
    const m=path.match(/^\/rest\/api\/3\/issue\/(LAB-\d+)\?fields=/);assert.ok(m,path);return res(s.issues[m[1]]);
  };
  globalThis.cwAgentGraph=async(q,v)=>({ok:true,json:async()=>{assert.equal(v.issueAri,ari('1'));return s.graph;}});
  const hooks=registerHooks({
    resolve(name,ctx,next){
      if(name==='@forge/api')return {shortCircuit:true,url:'mock:cw-agent-api'};
      if(name==='@forge/kvs')return {shortCircuit:true,url:'mock:cw-agent-kvs'};
      if(name==='./engine/index'&&ctx.parentURL.endsWith('/site-config-agent-resolver.js'))return next('./engine/index.ts',ctx);
      if(name==='./shared/fixtures/demo-input.json'&&ctx.parentURL.endsWith('/site-config-agent-resolver.js'))return {shortCircuit:true,url:'mock:cw-agent-fixture'};
      if(name==='./rovo-actions.js'&&ctx.parentURL.endsWith('/site-config-agent-resolver.js'))return {shortCircuit:true,url:'mock:cw-agent-legacy'};
      if(name==='./teamwork-graph-resolver.js'&&ctx.parentURL.endsWith('/site-config-agent-resolver.js'))return {shortCircuit:true,url:'mock:cw-agent-legacy'};
      return next(name,ctx);
    },
    load(url,ctx,next){
      if(url==='mock:cw-agent-api')return {shortCircuit:true,format:'module',source:"export const route=String.raw;export const getAppContext=()=>({installation:{contexts:[{cloudId:'"+cloud+"'}]}});export default {asUser:()=>({requestJira:globalThis.cwAgentRequest,requestTeamworkGraph:globalThis.cwAgentGraph})};"};
      if(url==='mock:cw-agent-kvs')return {shortCircuit:true,format:'module',source:'export const kvs=globalThis.cwAgentKvs;'};
      if(url==='mock:cw-agent-fixture')return {shortCircuit:true,format:'module',source:'export default '+JSON.stringify(demoInput)};
      if(url==='mock:cw-agent-legacy')return {shortCircuit:true,format:'module',source:'export const analyzeRisk=()=>{throw Error("legacy")};export const evaluateEvidence=analyzeRisk;export const getTeamworkGraphForAgent=analyzeRisk;'};
      return next(url,ctx);
    }
  });
  t.after(()=>{delete globalThis.cwAgentKvs;delete globalThis.cwAgentRequest;delete globalThis.cwAgentGraph;});
  let r;try{r=await import('../src/site-config-agent-resolver.js');}finally{hooks.deregister();}
  assert.equal((await r.analyzeRisk({issueKey:'LAB-4'})).status,'CONFIRMED_OUTAGE');
  assert.equal((await r.evaluateEvidence({issueKey:'LAB-4'})).verificationCost,250);
  assert.equal((await r.getTeamworkGraphForAgent({issueKey:'LAB-4',context:{cloudId:other}})).graphStatus,'MATCHED');
  assert.ok(calls.every(p=>!p.includes('CWMAINT')));
});
