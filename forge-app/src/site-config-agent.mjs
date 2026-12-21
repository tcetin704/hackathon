import { buildConfiguredActionPlan } from './site-config-jira-actions.mjs';
import {matchesVerificationRequest} from './site-config-verification-links.mjs';
import { validateSiteConfig } from './site-config.mjs';
import { GRAPH_QUERY, GRAPH_OPERATION, compareGraphLinks } from './teamwork-graph-service.js';

const legacyKeys=new Set(['CWMAINT-1','CWMAINT-2','CWMAINT-3']);
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const keyPattern=/^[A-Z][A-Z0-9_]{1,29}-[1-9][0-9]{0,19}$/;
const issueId=v=>typeof v==='string'&&/^[1-9][0-9]{0,19}$/.test(v);
const fail=(code,message)=>({ok:false,error:{code,message}});
const DISCLAIMER='Synthetic topology only. No production network safety guarantee or maintenance approval.';
const unknown=()=>fail('AGENT_READ_UNAVAILABLE','Configured maintenance data is unavailable or access could not be verified.');
const stale=()=>fail('STALE_INPUT','Configuration changed. Run the tool again.');

// The only permitted site identity comes from the installed Forge app or
// trusted function context, never from a model-produced payload.
export function configuredCloudId(contexts,context){
  const ids=[...new Set((Array.isArray(contexts)?contexts:[]).map(c=>c?.cloudId).filter(v=>typeof v==='string'&&uuid.test(v)))];
  const trusted=context?.cloudId;
  if(trusted!==undefined&&trusted!==null){
    if(typeof trusted!=='string'||!uuid.test(trusted)||!ids.includes(trusted))return null;
    return trusted;
  }
  return ids.length===1?ids[0]:null;
}

function validGraphIssue(issue,key,project){
  return issue?.key===key&&issueId(issue.id)&&issue.fields?.project?.key===project&&
    Array.isArray(issue.fields.labels)&&['cutwitness-demo','cutwitness-maintenance'].every(label=>issue.fields.labels.includes(label))&&
    Array.isArray(issue.fields.issuelinks);
}
async function graphForPlan(p,cloudId,io,now){
  if(!uuid.test(cloudId??''))return fail('NO_SITE_CONTEXT','Trusted Forge site context is unavailable.');
  const binding=p.config.jira,keys=Object.values(binding.tasks);
  const records=await Promise.all(keys.map(k=>io.readGraphIssue(k)));
  if(records.some((r,i)=>!validGraphIssue(r,keys[i],binding.projectKey))||
    new Set(records.map(r=>r.id)).size!==records.length||
    records.some(r=>p.issueIdentities?.[r.key]!==r.id))return unknown();
  const byKey=new Map(records.map(r=>[r.key,r]));
  const source=byKey.get(p.issueKey);
  const ari=id=>'ari:cloud:jira:'+cloudId+':issue/'+id;
  const links=new Map();
  let mismatch=false;
  // Only an app-recorded request from this exact revision and source identity
  // may be considered. Recheck access, identity and service desk/type as user.
  let verificationStatus='DISABLED';
  if(p.config.jsm){
    verificationStatus='NO_REGISTERED_REQUEST';
    try{
      if(!io.loadVerification||!io.readVerificationRequest)throw Error('Verification reader unavailable');
      const record=await io.loadVerification(p,source.id);
      if(record){
        const request=await io.readVerificationRequest(record.requestKey);
        if(!matchesVerificationRequest(request,record,p.config.jsm)||
          byKey.has(record.requestKey)||records.some(r=>r.id===record.requestId)){
          verificationStatus='UNAVAILABLE';mismatch=true;
        }else{
          byKey.set(record.requestKey,{id:record.requestId,key:record.requestKey,verification:true});
          verificationStatus='VERIFIED_REQUEST';
        }
      }
    }catch{verificationStatus='UNAVAILABLE';mismatch=true;}
  }
  for(const link of source.fields.issuelinks){
    for(const [direction,target] of [['outward',link?.outwardIssue],['inward',link?.inwardIssue]]){
      if(!byKey.has(target?.key)||target.key===source.key)continue;
      const verified=byKey.get(target.key);
      if(String(target.id)!==verified.id){mismatch=true;continue;}
      const existing=links.get(target.key)??{ari:ari(verified.id),issueKey:target.key,category:verified.verification?'EVIDENCE_REQUEST':'MAINTENANCE',relations:[]};
      const relation=link.type?.[direction]??link.type?.name;
      // The agent does not receive arbitrary Jira text or summaries.
      const safeRelation=relation==='relates to'?'relates to':'Linked work item';
      if(!existing.relations.includes(safeRelation))existing.relations.push(safeRelation);
      links.set(target.key,existing);
    }
  }
  const base={ok:true,source:'CONFIGURED_TEAMWORK_GRAPH',issueKey:p.issueKey,optionalScope:verificationStatus==='VERIFIED_REQUEST'?'CONFIGURED_MAINTENANCE_AND_VERIFICATION':'CONFIGURED_MAINTENANCE_ONLY',verificationStatus,
    revision:p.revision,cloudId,issueAri:ari(source.id),checkedAt:now().toISOString(),
    jiraLinks:[...links.values()].sort((a,b)=>a.issueKey.localeCompare(b.issueKey)),
    disclaimer:'Coordination links only. Only a registered and currently accessible verification request is eligible; older or unregistered requests are excluded. No physical dependency evidence, completed verification or maintenance approval.'};
  let result;
  try {
    const body=await io.queryGraph(GRAPH_QUERY,{issueAri:base.issueAri},GRAPH_OPERATION);
    result=compareGraphLinks(base,body,(k,nodeAri)=>{
      if(!byKey.has(k))return false;
      if(nodeAri!==ari(byKey.get(k).id)){mismatch=true;return false;}
      return true;
    });
  }catch{
    result={...base,graphStatus:'UNAVAILABLE',graphMessage:'Teamwork Graph request failed.',
      graphLinks:[],missingGraphLinks:[],graphOnlyLinks:[],hasNextPage:null};
  }
  if(mismatch&&result.graphStatus!=='UNAVAILABLE')result={...result,graphStatus:'PARTIAL',graphMessage:'Some configured link identities or verification request checks were incomplete.'};
  // No cloud ID or ARIs in the model response; scoped key-level findings suffice.
  const projectLinks=items=>items.map(({ari,...item})=>item);
  const {cloudId:unusedCloud,issueAri:unusedAri,...publicResult}=result;
  return {...publicResult,jiraLinks:projectLinks(result.jiraLinks),graphLinks:projectLinks(result.graphLinks),
    missingGraphLinks:projectLinks(result.missingGraphLinks),graphOnlyLinks:projectLinks(result.graphOnlyLinks)};
}

export function createSiteAgentService({store,checkAdmin,diagnose,io,demoInput,analyze,legacy,now=()=>new Date()}){
  return async function run(kind,payload,context){
    try {
      const issueKey=typeof payload?.issueKey==='string'?payload.issueKey.trim().toUpperCase():'';
      if(!keyPattern.test(issueKey))return fail('INVALID_INPUT','Provide a configured synthetic maintenance issue key.');
      const draft=await store.load();
      // Retain the original read-only demo when no draft exists. Never silently
      // fall back when a draft exists, is invalid, or storage is unavailable.
      if(draft.state==='UNCONFIGURED'&&draft.revision===0&&!draft.config){
        if(!legacyKeys.has(issueKey))return fail('SITE_CONFIG_REQUIRED','Save an installation configuration before using this issue.');
        return await legacy(kind,{issueKey},context);
      }
      if(draft.state!=='DRAFT'||!draft.config||!Number.isSafeInteger(draft.revision)||draft.revision<1)return unknown();
      if(await checkAdmin()!==true)return fail('FORBIDDEN','Configured tools require current Jira administrator access.');
      const config=validateSiteConfig(draft.config);
      if(!Object.values(config.jira.tasks).includes(issueKey))return fail('INVALID_INPUT','Issue is outside the saved maintenance configuration.');
      if((await diagnose(config)).jiraReady!==true)return unknown();
      const p=await buildConfiguredActionPlan({...draft,config},issueKey,{readIssue:io.readIssue,demoInput,analyze});
      const common={ok:true,source:'CONFIGURED_AGENT_PREVIEW',readOnly:true,revision:p.revision,issueKey,
        analyzedAt:now().toISOString(),currency:demoInput.currency,status:p.result.status,warnings:p.result.warnings,disclaimer:DISCLAIMER};
      let result;
      if(kind==='risk'){
        result={...common,horizonStart:p.horizonStart,
          maintenanceJobs:p.jobs.map(j=>({jobId:j.id,issueKey:j.issueKey,startMin:j.startMin,durationMin:j.durationMin,affectedResourceIds:j.affectedResourceIds})),
          scenarioResults:p.result.scenarioResults,recommendedShift:p.result.shift??null,
          evidenceQuestion:p.result.question??null};
      }else if(kind==='evidence'){
        result={...common,evidenceQuestion:p.result.question??null,verificationCost:p.result.question?.verificationCost??null,
          modeledDelayCost:p.result.shift?.delayCost??null,recommendedShift:p.result.shift??null};
      }else if(kind==='graph'){
        result=await graphForPlan(p,io.cloudId(context),io,now);
      }else return fail('INVALID_INPUT','Unknown read-only tool.');
      if((await store.load()).revision!==draft.revision)return stale();
      return result;
    }catch{return unknown();}
  };
}

