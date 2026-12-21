import {createBoundIssueReader} from './site-demo-property-reader.js';
import api,{route,getAppContext} from '@forge/api';
import {requireLegacyDemo} from './site-integration-mode-resolver.js';
import {createVerificationLinkStore} from './site-config-verification-links.mjs';
import {kvs} from '@forge/kvs';
import {createSiteConfigStore} from './site-config-store.mjs';
import {diagnoseJiraBindings} from './site-config-diagnostics.mjs';
import {createSiteAgentService,configuredCloudId} from './site-config-agent.mjs';
import {analyzeMaintenance} from './engine/index';
import demoInput from './shared/fixtures/demo-input.json';
import {analyzeRisk as legacyRisk,evaluateEvidence as legacyEvidence} from './rovo-actions.js';
import {getTeamworkGraphForAgent as legacyGraph} from './teamwork-graph-resolver.js';

async function get(path){
  const res=await api.asUser().requestJira(path,{headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('Jira access unavailable');
  return res.json();
}
const readIssue=createBoundIssueReader(get);
const run=createSiteAgentService({
  store:createSiteConfigStore(kvs),
  checkAdmin:async()=> (await get(route`/rest/api/3/mypermissions?permissions=ADMINISTER`))
    ?.permissions?.ADMINISTER?.havePermission===true,
  diagnose:config=>diagnoseJiraBindings(config,{
    readFields:()=>get(route`/rest/api/3/field`),
    readIssue:(key,fields)=>readIssue(key,['project','labels',...fields])
  }),
  io:{
    readIssue,
    readGraphIssue:key=>readIssue(key,['project','labels','issuelinks']),
    loadVerification:createVerificationLinkStore(kvs).load,
    readVerificationRequest:key=>get(route`/rest/servicedeskapi/request/${key}`),
    async queryGraph(query,variables,operationName){
      const res=await api.asUser().requestTeamworkGraph(query,variables,operationName);
      if(!res.ok)throw Error('Graph access unavailable');
      return res.json();
    },
    cloudId:context=>configuredCloudId(getAppContext()?.installation?.contexts,context)
  },
  demoInput,analyze:analyzeMaintenance,
  legacy:async(kind,payload,context)=>{
    const denied=await requireLegacyDemo();if(denied)return denied;
    if(kind==='risk')return legacyRisk(payload);
    if(kind==='evidence')return legacyEvidence(payload);
    if(kind==='graph')return legacyGraph({...payload,context:{cloudId:context?.cloudId}});
    return {ok:false,error:{code:'INVALID_INPUT',message:'Unknown tool.'}};
  }
});
export const analyzeRisk=(payload,context)=>run('risk',payload,context);
export const evaluateEvidence=(payload,context)=>run('evidence',payload,context);
export const getTeamworkGraphForAgent=(payload,context)=>run('graph',payload,context);


// Jira bridge context is trusted server-side; no payload-supplied issue or site.
export function getJiraTeamworkGraphContext(req){
  const context=req?.context;
  if(typeof context?.accountId!=='string'||!context.accountId)return {ok:false,error:{code:'FORBIDDEN',message:'Authenticated Jira context required.'}};
  return run('graph',{issueKey:context?.extension?.issue?.key},context);
}

