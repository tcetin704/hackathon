import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPortableDemoSetup} from '../src/site-demo-setup.mjs';
import {attachDemoProperty,DEMO_PROPERTY_FIELDS,DEMO_PROPERTY_KEY} from '../src/site-demo-property.mjs';
import {diagnoseSiteBindings} from '../src/site-config-product-diagnostics.mjs';
import {resolveSiteConfig} from '../src/site-config.mjs';
import {sandboxWritesAllowed} from '../src/site-config-jira-actions.mjs';
const demoInput=JSON.parse(readFileSync(new URL('../src/shared/fixtures/demo-input.json',import.meta.url)));
const req={context:{accountId:'admin',extension:{issue:{key:'LAB-10'}}}};
const confirmed={...req,payload:{confirmed:true,projectKey:'LAB',issueTypeId:'10001'}};
function fixture(overrides={}){
 let draft={state:'UNCONFIGURED',revision:0,config:null},claimed=false,created=[],records=new Map();
 const readIssue=async(key)=>{const r=records.get(key);return attachDemoProperty(r.issue,r.property);};
 const io={
  store:{load:async()=>draft,append:async(config,rev)=>{assert.equal(rev,0);assert.equal(draft.revision,0);return draft={state:'DRAFT',revision:1,config};}},
  checkAdmin:async()=>true,allowSetup:async()=>true,
  readCurrent:async key=>({key,fields:{project:{key:'LAB'},issuetype:{id:'10001',name:'Task',subtask:false,hierarchyLevel:0}}}),
  canCreate:async key=>key==='LAB',claim:async()=>{if(claimed)return false;claimed=true;return true;},
  createIssue:async body=>{
   const v=body.properties[0].value,key='LAB-'+(101+created.length);created.push(body);
   assert.equal(body.fields.project.key,'LAB');assert.equal(body.properties[0].key,DEMO_PROPERTY_KEY);
   records.set(key,{issue:{key,fields:{project:{key:'LAB'},labels:body.fields.labels,updated:'2026-12-21T12:00:00Z'}},property:{key:DEMO_PROPERTY_KEY,value:v}});
   return {key};
  },
  readIssue,diagnose:config=>diagnoseSiteBindings(config,{readFields:()=>{throw Error('Custom field endpoint must not be used');},readIssue}),demoInput,
  ...overrides
 };
 return {setup:createPortableDemoSetup(io),created,records,io,getDraft:()=>draft};
}
test('read-only setup preview, explicit confirmed creation and real property readback',async()=>{
 const f=fixture();const plan=await f.setup.preview(req);assert.equal(plan.ok,true);assert.equal(f.created.length,0);assert.equal(plan.setup.issueCount,3);
 const outcome=await f.setup.provision(confirmed);assert.equal(outcome.ok,true);assert.equal(f.created.length,3);
 assert.equal(outcome.draft.config.version,2);assert.equal(outcome.diagnostics.bindingsReady,true);
 assert.deepEqual(Object.keys(outcome.draft.config.jira.tasks),['J101','J102','J103']);
 assert.ok(f.created.every(b=>b.fields.summary.startsWith('[SYNTHETIC]')&&b.fields.labels.includes('cutwitness-demo')));
 assert.equal(f.created[0].properties[0].value.jobId,'J101');
 assert.equal((await f.setup.provision(confirmed)).ok,false);assert.equal(f.created.length,3);
});
test('confirmation, project, admin, create permission and legacy site are checked before writes',async()=>{
 for(const [input,override] of [
  [req,{}],[{...confirmed,payload:{...confirmed.payload,projectKey:'OTHER'}},{}],
  [confirmed,{checkAdmin:async()=>false}],[confirmed,{canCreate:async()=>false}],
  [confirmed,{allowSetup:async()=>false}],[{...confirmed,context:{}},{}]
 ]){
  const f=fixture(override);assert.equal((await f.setup.provision(input)).ok,false);assert.equal(f.created.length,0);
 }
});
test('partial create does not save a configuration or retry uncertain writes',async()=>{
 let n=0;const f=fixture({createIssue:async()=>{if(++n===2)throw Error('network');return {key:'LAB-'+n};}});
 const outcome=await f.setup.provision(confirmed);assert.equal(outcome.error.code,'SETUP_PARTIAL');assert.equal(outcome.created.length,2);assert.equal(f.getDraft().revision,0);
 assert.equal((await f.setup.provision(confirmed)).error.code,'SETUP_ALREADY_ATTEMPTED');assert.equal(n,3);
});
test('invalid property readback prevents activation',async()=>{
 const f=fixture({readIssue:async()=>({key:'LAB-101',fields:{}})});
 assert.equal((await f.setup.provision(confirmed)).ok,false);assert.equal(f.getDraft().revision,0);
});
test('property binding cannot contain arbitrary custom field IDs; write gate remains shut',async()=>{
 const f=fixture();const result=await f.setup.provision(confirmed);const c=result.draft.config;
 assert.equal(resolveSiteConfig({...c,jira:{...c.jira,fields:{...DEMO_PROPERTY_FIELDS,jobId:'customfield_1'}}}).ok,false);
 assert.equal(sandboxWritesAllowed({cloudId:'x'},c,'DEVELOPMENT',{CW_SANDBOX_CLOUD_ID:'x',CW_SANDBOX_PROJECT_KEY:'LAB'}),false);
 assert.throws(()=>attachDemoProperty({fields:{}},{key:DEMO_PROPERTY_KEY,value:{version:1,synthetic:false}}));
});
test('two concurrent setup requests create only three tasks',async()=>{
 const f=fixture();const outcomes=await Promise.all([f.setup.provision(confirmed),f.setup.provision(confirmed)]);
 assert.equal(outcomes.filter(r=>r.ok).length,1);assert.equal(f.created.length,3);
});
