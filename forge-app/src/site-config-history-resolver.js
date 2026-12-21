import {createBoundIssueReader} from './site-demo-property-reader.js';
import api,{route} from '@forge/api';
import {Queue} from '@forge/events';
import {createConfiguredAsyncAudit} from './site-config-async-audit.mjs';
import {kvs} from '@forge/kvs';
import {createSiteConfigStore} from './site-config-store.mjs';
import {diagnoseJiraBindings} from './site-config-diagnostics.mjs';
import {createConfiguredHistoryStore,createConfiguredHistoryHandlers} from './site-config-history.mjs';
import {analyzeMaintenance} from './engine/index';
import demoInput from './shared/fixtures/demo-input.json';

async function get(path){
  const response=await api.asUser().requestJira(path,{headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('Jira access unavailable');
  return response.json();
}
const readIssue=createBoundIssueReader(get);
const audit=createConfiguredAsyncAudit(kvs,new Queue({key:'cw-configured-risk-audit-queue'}));
const handlers=createConfiguredHistoryHandlers({
  audit,store:createSiteConfigStore(kvs),history:createConfiguredHistoryStore(kvs),
  checkAdmin:async()=> (await get(route`/rest/api/3/mypermissions?permissions=ADMINISTER`))
    ?.permissions?.ADMINISTER?.havePermission===true,
  diagnose:config=>diagnoseJiraBindings(config,{
    readFields:()=>get(route`/rest/api/3/field`),
    readIssue:(key,fields)=>readIssue(key,['project','labels',...fields])
  }),readIssue,demoInput,analyze:analyzeMaintenance
});
export const recordConfiguredAnalysis=handlers.record;
export const getConfiguredAnalysisHistory=handlers.list;


export const queueConfiguredRiskAudit=handlers.queue;
export const getConfiguredRiskAudit=handlers.auditStatus;
