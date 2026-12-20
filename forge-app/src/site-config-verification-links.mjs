import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const key=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{1,29}-[1-9][0-9]{0,19}$/.test(v);
const same=(v,expected)=>v===expected||(Number.isSafeInteger(v)&&String(v)===expected);
function scope(plan,sourceId){
  if(!plan.config.jsm||!id(sourceId)||!key(plan.issueKey)||!Number.isSafeInteger(plan.revision)||plan.revision<1||
    !Object.values(plan.config.jira.tasks).includes(plan.issueKey))throw Error('Invalid verification scope');
  return 'cw:configured-verification:v1:'+hash({revision:plan.revision,config:plan.config,sourceKey:plan.issueKey,
    sourceId,serviceId:plan.serviceId,horizon:plan.horizonStart});
}
export function matchesVerificationRequest(request,record,binding){
  return request?.issueKey===record.requestKey&&same(request.issueId,record.requestId)&&
    same(request.serviceDeskId,binding.serviceDeskId)&&same(request.requestTypeId,binding.requestTypeId);
}
export function createVerificationLinkStore(kvs){
  async function record(plan,request){
    const sourceId=plan.issueIdentities?.[plan.issueKey];
    const storageKey=scope(plan,sourceId);
    if(!key(request?.issueKey)||!id(String(request?.issueId??''))||
      Object.values(plan.config.jira.tasks).includes(request.issueKey))throw Error('Invalid verification request');
    const row={sourceKey:plan.issueKey,sourceId,requestKey:request.issueKey,requestId:String(request.issueId)};
    if(!matchesVerificationRequest(request,row,plan.config.jsm))throw Error('Unexpected request destination');
    try{await kvs.set(storageKey,row,{keyPolicy:'FAIL_IF_EXISTS'});}
    catch(error){
      const existing=await kvs.get(storageKey);
      if(!existing||JSON.stringify(existing)!==JSON.stringify(row))throw error;
    }
  }
  async function load(plan,sourceId){
    const storageKey=scope(plan,sourceId),row=await kvs.get(storageKey);
    if(row===undefined)return null;
    if(row?.sourceKey!==plan.issueKey||row.sourceId!==sourceId||!key(row.requestKey)||!id(row.requestId)||
      Object.values(plan.config.jira.tasks).includes(row.requestKey))throw Error('Invalid verification record');
    return {requestKey:row.requestKey,requestId:row.requestId};
  }
  return {record,load};
}
