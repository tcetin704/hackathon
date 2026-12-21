import api,{route} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createSiteConfigStore} from './site-config-store.mjs';
import {createPortableDemoSetup} from './site-demo-setup.mjs';
import {createBoundIssueReader} from './site-demo-property-reader.js';
import {diagnoseSiteBindings} from './site-config-product-diagnostics.mjs';
import {isOriginalDemoSite,isSupportedCloudSite} from './site-integration-mode.mjs';
import demoInput from './shared/fixtures/demo-input.json';

async function get(path){
  const res=await api.asUser().requestJira(path,{headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('Jira read failed');
  return res.json();
}
const readIssue=createBoundIssueReader(get);
const setup=createPortableDemoSetup({
  store:createSiteConfigStore(kvs),
  checkAdmin:async()=> (await get(route`/rest/api/3/mypermissions?permissions=ADMINISTER`))?.permissions?.ADMINISTER?.havePermission===true,
  allowSetup:async()=>{const info=await get(route`/rest/api/2/serverInfo`);return isSupportedCloudSite(info)&&!isOriginalDemoSite(info);},
  readCurrent:key=>get(route`/rest/api/3/issue/${key}?fields=project,issuetype`),
  canCreate:async projectKey=>(await get(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=CREATE_ISSUES`))?.permissions?.CREATE_ISSUES?.havePermission===true,
  claim:async()=>{try{await kvs.set('cw:portable-demo:attempt:v1',{attempted:true},{keyPolicy:'FAIL_IF_EXISTS'});return true;}catch{return false;}},
  createIssue:async body=>{
    const res=await api.asUser().requestJira(route`/rest/api/3/issue`,{method:'POST',
      headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
    if(res.status!==201)throw Error('Issue creation not confirmed');
    return res.json();
  },
  readIssue,diagnose:config=>diagnoseSiteBindings(config,{
    readFields:()=>get(route`/rest/api/3/field`),
    readIssue:(key,fields)=>readIssue(key,['project','labels',...fields])
  }),demoInput
});
export const previewPortableDemoSetup=setup.preview;
export const provisionPortableDemoSetup=setup.provision;
