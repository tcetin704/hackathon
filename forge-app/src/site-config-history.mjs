import { createHash } from 'node:crypto';
import { validateSiteConfig } from './site-config.mjs';
import { buildConfiguredActionPlan } from './site-config-jira-actions.mjs';

export const MAX_HISTORY = 20;
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail = (code,message) => ({ok:false,error:{code,message}});
const stale = () => fail('SITE_CONFIG_CONFLICT','Draft changed; reload before using analysis history.');
const unavailable = () => fail('HISTORY_UNAVAILABLE','Configured analysis history is unavailable.');
const isHash = s => typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
const statuses = new Set(['CONFIRMED_OUTAGE','POTENTIAL_OUTAGE','SAFE_IN_MODEL','INSUFFICIENT_EVIDENCE']);
const validMin = x => Number.isSafeInteger(x)&&x>=0;
function cleanSummary(value, scenarioIds){
  if(!statuses.has(value?.status)||!Array.isArray(value.scenarios)||value.scenarios.length!==scenarioIds.length)throw Error('Invalid history summary');
  const scenarios=scenarioIds.map(id=>{
    const matches=value.scenarios.filter(s=>s?.scenarioId===id);
    if(matches.length!==1||!validMin(matches[0].outageMin))throw Error('Invalid history scenario');
    return {scenarioId:id,outageMin:matches[0].outageMin};
  });
  return {status:value.status,scenarios};
}
function parseRow(row,slot,scope,scenarioIds){
  if(row?.slot!==slot||row.scope!==scope||!isHash(row.snapshotId)||
    typeof row.recordedAt!=='string'||!Number.isFinite(Date.parse(row.recordedAt)))throw Error('Invalid history record');
  return {slot,snapshotId:row.snapshotId,recordedAt:row.recordedAt,...cleanSummary(row,scenarioIds)};
}
export function createConfiguredHistoryStore(kvs){
  const key=(scope,n)=>'cw:configured-history:v1:'+scope+':'+n;
  async function list(scope,scenarioIds){
    if(!isHash(scope))throw Error('Invalid history scope');
    const raw=[];
    for(let start=1;start<=MAX_HISTORY;start+=5){
      const batch=await Promise.all(Array.from({length:Math.min(5,MAX_HISTORY-start+1)},(_,i)=>kvs.get(key(scope,start+i))));
      raw.push(...batch);
      if(batch.every(v=>v===undefined))break;
    }
    const rows=[];
    let gap=false;
    for(let i=0;i<raw.length;i++){
      if(raw[i]===undefined){gap=true;continue;}
      if(gap)throw Error('Invalid history sequence');
      rows.push(parseRow(raw[i],i+1,scope,scenarioIds));
    }
    return rows;
  }
  async function append(scope,scenarioIds,snapshot,now){
    const summary=cleanSummary(snapshot,scenarioIds);
    if(!isHash(snapshot.snapshotId))throw Error('Invalid snapshot');
    for(let attempt=0;attempt<4;attempt++){
      const rows=await list(scope,scenarioIds);
      const last=rows.at(-1);
      if(last?.snapshotId===snapshot.snapshotId)return {status:'UNCHANGED',rows};
      if(rows.length===MAX_HISTORY)return {status:'LIMIT_REACHED',rows};
      const slot=rows.length+1;
      const row={slot,scope,snapshotId:snapshot.snapshotId,recordedAt:now().toISOString(),...summary};
      try{
        await kvs.set(key(scope,slot),row,{keyPolicy:'FAIL_IF_EXISTS'});
        return {status:'SAVED',rows:[...rows,parseRow(row,slot,scope,scenarioIds)]};
      }catch(error){
        if(await kvs.get(key(scope,slot))===undefined)throw error;
      }
    }
    throw Error('Concurrent history update; reload');
  }
  return {list,append};
}

function publicRows(rows){
  return rows.map(({snapshotId,...row})=>row);
}
function compare(rows){
  if(rows.length<2)return null;
  const first=rows.at(-2),last=rows.at(-1);
  return {fromSlot:first.slot,toSlot:last.slot,fromStatus:first.status,toStatus:last.status,
    scenarios:last.scenarios.map(s=>({scenarioId:s.scenarioId,previousOutageMin:first.scenarios.find(p=>p.scenarioId===s.scenarioId).outageMin,
      currentOutageMin:s.outageMin,deltaMin:s.outageMin-first.scenarios.find(p=>p.scenarioId===s.scenarioId).outageMin}))};
}

export function createConfiguredHistoryHandlers({store,history,checkAdmin,diagnose,readIssue,demoInput,analyze,audit,now=()=>new Date()}){
  async function run(req,mode){
    const save=mode==='record', queueAudit=mode==='queue';
    try{
      if(typeof req?.context?.accountId!=='string'||!req.context.accountId||await checkAdmin()!==true)
        return fail('FORBIDDEN','Jira administrator access is required.');
      const payload=req?.payload;
      if(!payload||typeof payload!=='object'||Array.isArray(payload)||
        Object.keys(payload).some(k=>k!=='expectedRevision'&&!((save||queueAudit)&&k==='confirmed'))||
        !Number.isSafeInteger(payload.expectedRevision)||payload.expectedRevision<1||
        ((save||queueAudit)&&payload.confirmed!==true))return fail('INVALID_INPUT','Select a saved revision and confirm recording the analysis.');
      const draft=await store.load();
      if(draft.state!=='DRAFT'||draft.revision!==payload.expectedRevision||!draft.config)return stale();
      const config=validateSiteConfig(draft.config);
      const issueKey=req.context?.extension?.issue?.key;
      if(!Object.values(config.jira.tasks).includes(issueKey))return fail('INVALID_INPUT','Open a configured maintenance issue.');
      if((await diagnose(config)).jiraReady!==true)return unavailable();
      const ids=new Map();
      // Use the same authenticated records for the engine and immutable issue identity.
      const plan=await buildConfiguredActionPlan({...draft,config},issueKey,{demoInput,analyze,readIssue:async(key,fields)=>{
        const issue=await readIssue(key,fields);
        if(typeof issue?.id!=='string'||! /^[1-9][0-9]{0,19}$/.test(issue.id))throw Error('Invalid Jira identity');
        ids.set(key,issue.id);
        return issue;
      }});
      const identities=Object.values(config.jira.tasks).sort().map(key=>[key,ids.get(key)]);
      if(ids.size!==3||new Set(ids.values()).size!==3)return unavailable();
      const scenarioIds=demoInput.scenarios.map(s=>s.id ?? s.scenarioId);
      if(scenarioIds.some(id=>typeof id!=='string')||new Set(scenarioIds).size!==scenarioIds.length)return unavailable();
      // Site isolation is provided by Forge KVS; scope additionally includes the
      // entire binding revision, real record identities and synthetic model fixture.
      const scope=hash({domain:'CW_CONFIGURED_HISTORY_V1',revision:draft.revision,config,identities,demoInput});
      const summary=cleanSummary({status:plan.result.status,scenarios:plan.result.scenarioResults.map(s=>({scenarioId:s.scenarioId,outageMin:s.outageMin}))},scenarioIds);
      const snapshotId=hash({jobs:plan.jobs,summary});
      if((await store.load()).revision!==draft.revision)return stale();
      const result=save?await history.append(scope,scenarioIds,{snapshotId,...summary},now):
        {status:'READ_ONLY',rows:await history.list(scope,scenarioIds)};
      if((await store.load()).revision!==draft.revision)return stale();
      if(mode==='queue'||mode==='auditStatus'){
        if(!audit)return unavailable();
        const auditResult=await (queueAudit?audit.start(scope,publicRows(result.rows)):audit.status(scope,publicRows(result.rows)));
        if((await store.load()).revision!==draft.revision)return stale();
        return auditResult.ok?{...auditResult,source:'CONFIGURED_RISK_AUDIT',revision:draft.revision}:auditResult;
      }
      return {ok:true,revision:draft.revision,source:'CONFIGURED_HISTORY',saveStatus:result.status,
        limit:MAX_HISTORY,entries:publicRows(result.rows),comparison:compare(result.rows),
        disclaimer:'Synthetic model history only. Changes in modeled outage are not measured avoided downtime or maintenance approval.'};
    }catch{return unavailable();}
  }
  return {record:req=>run(req,'record'),list:req=>run(req,'list'),queue:req=>run(req,'queue'),auditStatus:req=>run(req,'auditStatus')};
}

