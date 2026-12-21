import {createBoundIssueReader} from './site-demo-property-reader.js';
import api, { route, getAppContext } from '@forge/api';
import {createVerificationLinkStore} from './site-config-verification-links.mjs';
import { kvs } from '@forge/kvs';
import { createSiteConfigStore } from './site-config-store.mjs';
import { diagnoseSiteBindings } from './site-config-product-diagnostics.mjs';
import { createConfiguredProductOperations, productWriteAllowed } from './site-config-product-actions.mjs';
import { createConfiguredJiraActions, sandboxWritesAllowed } from './site-config-jira-actions.mjs';
import { analyzeMaintenance } from './engine/index';
import demoInput from './shared/fixtures/demo-input.json';

async function get(url) {
  const res=await api.asUser().requestJira(url,{headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('Jira read failed');
  return res.json();
}
async function write(url,method,data,statuses) {
  const res=await api.asUser().requestJira(url,{method,
    headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!statuses.includes(res.status))throw Error('Jira write not confirmed');
  return res;
}
const readIssue=createBoundIssueReader(get);
const io={
  readIssue,
  async readRelatesType(){
    const data=await get(route`/rest/api/3/issueLinkType`);
    const matches=data.issueLinkTypes?.filter(t=>t.name==='Relates'&&
      typeof t.inward==='string'&&t.inward===t.outward&&/^[1-9][0-9]*$/.test(String(t.id)));
    return matches?.length===1?String(matches[0].id):null;
  },
  async findLink(key,target,typeId){
    const data=await readIssue(key,['issuelinks']);
    if(data.key!==key||!Array.isArray(data.fields?.issuelinks))throw Error('Invalid links');
    const link=data.fields.issuelinks.find(l=>String(l.type?.id)===typeId&&
      (l.inwardIssue?.key===target||l.outwardIssue?.key===target));
    return link?.id??null;
  },
  async addComment(key,body){
    const res=await write(route`/rest/api/3/issue/${key}/comment`,'POST',{body},[201]);
    const data=await res.json();return data.id??null;
  },
  async createLink(key,target,typeId){
    await write(route`/rest/api/3/issueLink`,'POST',{type:{id:typeId},outwardIssue:{key},
      inwardIssue:{key:target}},[201]);
  },
  async updateDates(key,fields){
    await write(route`/rest/api/3/issue/${key}`,'PUT',{fields},[200,204]);
  }
};
async function confluence(url,options={}){
  const res=await api.asUser().requestConfluence(url,{headers:{Accept:'application/json','Content-Type':'application/json'},...options});
  if(!res.ok)throw Error('Confluence request failed');
  return res.json();
}
const readWorkspaces=()=>get(route`/rest/servicedeskapi/assets/workspace`);
const readObjectType=(workspace,b)=>get(route`/jsm/assets/workspace/${workspace}/v1/objecttype/${b.objectTypeId}`);
const products=createConfiguredProductOperations({
  ...io,readWorkspaces,readObjectType,
  recordVerification:createVerificationLinkStore(kvs).record,
  createRequest:async data=>(await write(route`/rest/servicedeskapi/request`,'POST',data,[201])).json(),
  readRequest:key=>get(route`/rest/servicedeskapi/request/${key}`),
  createPage:data=>confluence(route`/wiki/api/v2/pages`,{method:'POST',body:JSON.stringify(data)}),
  readPage:id=>confluence(route`/wiki/api/v2/pages/${id}?body-format=storage`),
  queryAssets:async(workspace,aql)=>(await write(route`/jsm/assets/workspace/${workspace}/v1/object/aql?startAt=0&maxResults=50&includeAttributes=false`,'POST',{qlQuery:aql},[200])).json()
});
const handlers=createConfiguredJiraActions({
  store:createSiteConfigStore(kvs),
  checkAdmin:async()=> (await get(route`/rest/api/3/mypermissions?permissions=ADMINISTER`))
    ?.permissions?.ADMINISTER?.havePermission===true,
  diagnose:config=>diagnoseSiteBindings(config,{
    readFields:()=>get(route`/rest/api/3/field`),
    readIssue:(key,fields)=>readIssue(key,['project','labels',...fields]),
    readRequestType:b=>get(route`/rest/servicedeskapi/servicedesk/${b.serviceDeskId}/requesttype/${b.requestTypeId}`),
    readRequestFields:b=>get(route`/rest/servicedeskapi/servicedesk/${b.serviceDeskId}/requesttype/${b.requestTypeId}/field`),
    readParentPage:b=>confluence(route`/wiki/api/v2/pages/${b.parentPageId}`),
    readWorkspaces,readObjectType
  }),
  canWrite:(context,config,kind)=>sandboxWritesAllowed(context,config,getAppContext().environmentType,process.env)&&productWriteAllowed(config,kind,process.env),
  claim:async (operation,metadata)=>{
    const key='cw:configured-jira-action:v1:'+operation;
    try {await kvs.set(key,{state:'ATTEMPTED',...metadata},{keyPolicy:'FAIL_IF_EXISTS'});return true;}
    catch(error){if(await kvs.get(key)!==undefined)return false;throw error;}
  },
  auditOutcome:async (operation,outcome)=>{
    const key='cw:configured-jira-action:v1:'+operation+':outcome';
    await kvs.set(key,outcome,{keyPolicy:'FAIL_IF_EXISTS'});
  },
  io,demoInput,analyze:analyzeMaintenance,products
});
export const prepareConfiguredJiraAction=handlers.prepare;
export const executeConfiguredJiraAction=handlers.execute;


