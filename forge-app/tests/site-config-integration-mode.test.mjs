import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSiteIntegrationMode,isOriginalDemoSite,isSupportedCloudSite} from '../src/site-integration-mode.mjs';
const original='https://one-atlas-w8t8a.atlassian.net';
const empty={state:'UNCONFIGURED',revision:0,config:null};
const configured={state:'DRAFT',revision:1,config:{version:1}};
const req={context:{accountId:'admin',extension:{issue:{key:'CWMAINT-1'}}}};
function fixture(){
  const state={draft:empty,baseUrl:original,reads:0,executions:0};
  const service=createSiteIntegrationMode({store:{load:async()=>state.draft},readServerInfo:async()=>{state.reads++;return {baseUrl:state.baseUrl};}});
  const wrapped=service.wrap(async request=>{state.executions++;return {ok:true,key:request.context.extension.issue.key};});
  return {state,service,wrapped};
}
test('exact original canonical host allowed only before configuring; malicious variants rejected',()=>{
  assert.equal(isOriginalDemoSite({baseUrl:original}),true);
  assert.equal(isOriginalDemoSite({baseUrl:original+'/'}),true);
  for(const baseUrl of [original+'.evil.test',original+'?x=1',original+':443','http://one-atlas-w8t8a.atlassian.net','https://user@one-atlas-w8t8a.atlassian.net']){
    assert.equal(isOriginalDemoSite({baseUrl}),false);assert.equal(isSupportedCloudSite({baseUrl}),false);
  }
});
test('legacy handler executes only on original unconfigured site',async()=>{
  const f=fixture();assert.equal((await f.service.getMode(req)).mode,'LEGACY_DEMO');
  assert.equal((await f.wrapped(req)).ok,true);
  f.state.baseUrl='https://independent-lab.atlassian.net';
  assert.equal((await f.service.getMode(req)).mode,'SETUP_REQUIRED');
  assert.equal((await f.wrapped({...req,payload:{baseUrl:original}})).error.code,'LEGACY_DISABLED');
  assert.equal(f.state.executions,1);
});
test('configured site cannot invoke legacy handlers even on original hostname',async()=>{
  const f=fixture();f.state.draft=configured;
  assert.equal((await f.service.getMode(req)).mode,'CONFIGURED');
  assert.equal((await f.wrapped(req)).error.code,'LEGACY_DISABLED');
  assert.equal(f.state.reads,0);assert.equal(f.state.executions,0);
});
test('permission context, malformed storage and invalid server information fail closed',async()=>{
  const f=fixture();assert.equal((await f.wrapped({payload:{accountId:'admin'}})).error.code,'FORBIDDEN');
  f.state.draft={state:'UNKNOWN'};assert.equal((await f.wrapped(req)).error.code,'SITE_MODE_UNAVAILABLE');
  f.state.draft=empty;f.state.baseUrl=null;assert.equal((await f.wrapped(req)).error.code,'SITE_MODE_UNAVAILABLE');
  assert.equal(f.state.executions,0);
});
test('storage or server failure and revision drift never enter legacy handlers',async()=>{
  for(const deps of [
    {store:{load:async()=>{throw Error('secret');}},readServerInfo:async()=>({baseUrl:original})},
    {store:{load:async()=>empty},readServerInfo:async()=>{throw Error('secret');}},
    {store:{load:(()=>{let n=0;return async()=>++n===1?empty:configured;})()},readServerInfo:async()=>({baseUrl:original})}
  ]){
    const s=createSiteIntegrationMode(deps),r=await s.wrap(()=>assert.fail('legacy execution'))(req);
    assert.equal(r.error.code,'SITE_MODE_UNAVAILABLE');assert.ok(!JSON.stringify(r).includes('secret'));
  }
});
test('all known fixed-destination bridge resolvers are wrapped; configured actions stay separate',()=>{
  const source=readFileSync(new URL('../src/index.js',import.meta.url),'utf8');
  const names=['analyzeJiraMaintenance','getJiraAnalysisHistory','saveJiraMaintenanceAnalysis','createEvidenceVerificationRequest',
    'applyJiraMaintenanceShift','createMaintenanceConflictLink','publishConfluenceRiskReport','verifyJiraMaintenanceAssets','queueJiraRiskAudit','getJiraRiskAudit'];
  for(const name of names)assert.match(source,new RegExp("resolver\\.define\\(\\s*'"+name+"'\\s*,\\s*legacyDemoOnly\\("));
  assert.match(source,/resolver\.define\('executeConfiguredJiraAction', executeConfiguredJiraAction\)/);
});
