import api,{route} from '@forge/api';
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
const readIssue=(key,fields)=>get(route`/rest/api/3/issue/${key}?fields=${fields.join(',')}`);
const handlers=createConfiguredHistoryHandlers({
  store:createSiteConfigStore(kvs),history:createConfiguredHistoryStore(kvs),
  checkAdmin:async()=> (await get(route`/rest/api/3/mypermissions?permissions=ADMINISTER`))
    ?.permissions?.ADMINISTER?.havePermission===true,
  diagnose:config=>diagnoseJiraBindings(config,{
    readFields:()=>get(route`/rest/api/3/field`),
    readIssue:(key,fields)=>readIssue(key,['project','labels',...fields])
  }),readIssue,demoInput,analyze:analyzeMaintenance
});
export const recordConfiguredAnalysis=handlers.record;
export const getConfiguredAnalysisHistory=handlers.list;
