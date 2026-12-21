import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const isHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const statuses=new Set(['CONFIRMED_OUTAGE','POTENTIAL_OUTAGE','SAFE_IN_MODEL','INSUFFICIENT_EVIDENCE']);
const fail=(code,message)=>({ok:false,error:{code,message}});
const key=(scope,id,part)=>'cw:configured-risk-audit:v1:'+scope+':'+id+':'+part;
const disclaimer='Synthetic model history only; not actual service downtime, compliance audit or maintenance approval.';

function validateRecords(rows){
  if(!Array.isArray(rows)||rows.length<1||rows.length>20)throw Error('Invalid audit history');
  const first=rows[0]?.scenarios;
  if(!Array.isArray(first)||first.length<1||first.length>64)throw Error('Invalid scenarios');
  const ids=first.map(s=>s?.scenarioId);
  if(ids.some(id=>typeof id!=='string'||!id||id.length>100)||new Set(ids).size!==ids.length)throw Error('Invalid scenario IDs');
  return rows.map((row,i)=>{
    if(row?.slot!==i+1||!statuses.has(row.status)||typeof row.recordedAt!=='string'||
      !Number.isFinite(Date.parse(row.recordedAt))||!Array.isArray(row.scenarios)||row.scenarios.length!==ids.length)
      throw Error('Invalid audit record');
    return {slot:row.slot,recordedAt:row.recordedAt,status:row.status,scenarios:ids.map(id=>{
      const matches=row.scenarios.filter(s=>s?.scenarioId===id);
      if(matches.length!==1||!Number.isSafeInteger(matches[0].outageMin)||matches[0].outageMin<0)throw Error('Invalid outage');
      return {scenarioId:id,outageMin:matches[0].outageMin};
    })};
  });
}
function auditIdentity(scope,rows){
  if(!isHash(scope))throw Error('Invalid audit scope');
  return hash({scope,rows});
}
export function summarizeConfiguredHistory(rows){
  rows=validateRecords(rows);
  const latest=rows.at(-1),previous=rows.at(-2);
  return {recordCount:rows.length,latestStatus:latest.status,previousStatus:previous?.status??null,
    recordedThrough:latest.recordedAt,riskCounts:[...statuses].map(status=>({status,count:rows.filter(r=>r.status===status).length})),
    scenarios:latest.scenarios.map(s=>({scenarioId:s.scenarioId,latestMin:s.outageMin,
      previousMin:previous?.scenarios.find(x=>x.scenarioId===s.scenarioId)?.outageMin??null,
      deltaMin:previous?s.outageMin-previous.scenarios.find(x=>x.scenarioId===s.scenarioId).outageMin:null,
      maxOutageMin:Math.max(...rows.map(r=>r.scenarios.find(x=>x.scenarioId===s.scenarioId).outageMin))}))};
}

export function createConfiguredAsyncAudit(kvs,queue,now=()=>new Date()){
  function requestMatches(req,scope,id){
    return req?.scope===scope&&req.auditId===id&&typeof req.createdAt==='string'&&
      Number.isFinite(Date.parse(req.createdAt))&&auditIdentity(scope,validateRecords(req.rows))===id;
  }
  async function inspect(scope,id){
    const request=await kvs.get(key(scope,id,'request'));
    if(request===undefined)return {ok:true,status:'NO_AUDIT',disclaimer};
    if(!requestMatches(request,scope,id))throw Error('Invalid stored audit');
    const outcome=await kvs.get(key(scope,id,'outcome'));
    const submission=await kvs.get(key(scope,id,'submission'));
    const base={ok:true,createdAt:request.createdAt,recordCount:request.rows.length,disclaimer};
    if(outcome!==undefined){
      if(outcome.auditId!==id||outcome.scope!==scope||!['COMPLETED','FAILED'].includes(outcome.status)||
        typeof outcome.completedAt!=='string'||!Number.isFinite(Date.parse(outcome.completedAt)))throw Error('Invalid audit outcome');
      // Recompute from pinned records to avoid trusting an arbitrary stored summary.
      if(outcome.status==='COMPLETED'){
        const expected=summarizeConfiguredHistory(request.rows);
        if(!isDeepStrictEqual(outcome.summary,expected))throw Error('Audit outcome mismatch');
        return {...base,status:'COMPLETED',completedAt:outcome.completedAt,summary:expected};
      }
      return {...base,status:'FAILED',completedAt:outcome.completedAt};
    }
    const pending=now().getTime()-Date.parse(request.createdAt)>96*60*60*1000?'UNCONFIRMED':
      submission?.status==='QUEUED'?'QUEUED':submission?.status==='SUBMISSION_UNCONFIRMED'?'SUBMISSION_UNCONFIRMED':'SUBMISSION_PENDING';
    return {...base,status:pending};
  }
  async function start(scope,rows){
    if(!rows.length)return fail('NO_HISTORY','Record at least one analysis first.');
    rows=validateRecords(rows);const id=auditIdentity(scope,rows);
    const request={scope,auditId:id,createdAt:now().toISOString(),rows};
    try{await kvs.set(key(scope,id,'request'),request,{keyPolicy:'FAIL_IF_EXISTS'});}
    catch(error){
      if(await kvs.get(key(scope,id,'request'))===undefined)throw error;
      // Existing request is never silently resubmitted, even after an ambiguous push.
      return inspect(scope,id);
    }
    let status;
    try{
      const result=await queue.push({body:{scope,auditId:id},concurrency:{key:'cw-configured-audit-'+scope,limit:1}});
      status=typeof result?.jobId==='string'&&result.jobId?'QUEUED':'SUBMISSION_UNCONFIRMED';
    }catch{status='SUBMISSION_UNCONFIRMED';}
    try{await kvs.set(key(scope,id,'submission'),{status});}catch{/* Consumer may still finish. */}
    return inspect(scope,id);
  }
  async function status(scope,rows){
    if(!rows.length)return {ok:true,status:'NO_AUDIT',disclaimer};
    return inspect(scope,auditIdentity(scope,validateRecords(rows)));
  }
  async function consume(event){
    const {scope,auditId:id}=event?.body??{};
    if(!isHash(scope)||!isHash(id))return;
    const request=await kvs.get(key(scope,id,'request'));
    if(!requestMatches(request,scope,id))throw Error('Audit request unavailable');
    if(await kvs.get(key(scope,id,'outcome'))!==undefined)return;
    const common={scope,auditId:id,completedAt:now().toISOString()};
    let outcome;
    try{outcome={...common,status:'COMPLETED',summary:summarizeConfiguredHistory(request.rows)};}
    catch(error){
      if((event.retryContext?.retryCount??0)<3)throw error;
      outcome={...common,status:'FAILED'};
    }
    try{await kvs.set(key(scope,id,'outcome'),outcome,{keyPolicy:'FAIL_IF_EXISTS'});}
    catch(error){if(await kvs.get(key(scope,id,'outcome'))===undefined)throw error;}
  }
  return {start,status,consume};
}
