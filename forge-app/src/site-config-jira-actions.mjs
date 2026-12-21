import { createHash } from 'node:crypto';
import { validateSiteConfig } from './site-config.mjs';
import { parseMaintenanceJob, parseJiraTime } from './jira-maintenance-input.mjs';
import { buildConflictLinkProposals, buildScheduleProposal } from './jira-maintenance-proposals.mjs';

import { configuredProductActions, productOperationIdentity } from './site-config-product-actions.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (code,message) => ({ok:false,error:{code,message}});
const stale = () => fail('STALE_INPUT','Configuration or maintenance data changed. Prepare a new plan.');
const unavailable = () => fail('ACTION_UNAVAILABLE','Cannot prepare configured Jira actions.');
const fieldsFor = b => [...Object.values(b.fields),'project','labels','updated'];

export function sandboxWritesAllowed(context, config, environmentType, env) {
  return config.version!==2 && String(environmentType).toUpperCase() === 'DEVELOPMENT' &&
    !!env.CW_SANDBOX_CLOUD_ID && context?.cloudId === env.CW_SANDBOX_CLOUD_ID &&
    !!env.CW_SANDBOX_PROJECT_KEY && config.jira.projectKey === env.CW_SANDBOX_PROJECT_KEY &&
    config.jira.projectKey !== 'CWMAINT';
}

export async function buildConfiguredActionPlan(draft, issueKey, {readIssue,demoInput,analyze}) {
  const config = validateSiteConfig(draft.config), b=config.jira;
  if (!Object.values(b.tasks).includes(issueKey)) throw Error('Unconfigured issue');
  const issueIdentities={};
  const jobs=await Promise.all(Object.entries(b.tasks).map(async ([jobId,key]) =>{
    const issue=await readIssue(key,fieldsFor(b));
    if(typeof issue?.id==='string'&&/^[1-9][0-9]{0,19}$/.test(issue.id))issueIdentities[key]=issue.id;
    return parseMaintenanceJob(issue,{jobId,key},{fieldIds:b.fields,projectKey:b.projectKey,demoInput});
  }));
  const input={...demoInput,jobs}, result=analyze(input);
  const fingerprint=hash({domain:'CW_CONFIGURED_ACTION_V1',revision:draft.revision,config,issueKey,issueIdentities:Object.entries(issueIdentities).sort(),input,result});
  const actions=[{id:'comment',kind:'COMMENT',target:issueKey}];
  const shift=buildScheduleProposal(input,result);
  if (shift?.issueKey===issueKey) actions.push({id:'shift',kind:'SHIFT',target:issueKey,
    oldStart:shift.oldStart,oldEnd:shift.oldEnd,newStart:shift.newStart,newEnd:shift.newEnd,
    delayMin:shift.delayMin,sourceVersion:shift.sourceVersion});
  for(const link of buildConflictLinkProposals(input,result,issueKey)) {
    actions.push({id:'link:'+link.targetIssueKey,kind:'LINK',target:link.targetIssueKey});
  }
  return {fingerprint,actions,result,issueKey,jobs,issueIdentities,revision:draft.revision,config,serviceId:input.serviceId,horizonStart:input.horizonStart};
}

function commentBody(plan) {
  const lines=['CutWitness + RouteGuard — configured synthetic maintenance report',
    'Model only. No maintenance approval or live network safety guarantee.',
    'Risk status: '+plan.result.status,'Draft revision: '+plan.revision,
    ...plan.jobs.map(j=>j.issueKey+' / '+j.id+': start '+j.startMin+' min, duration '+j.durationMin+' min'),
    ...plan.result.scenarioResults.map(s=>s.scenarioId+': '+s.outageMin+' modeled outage minutes'),
    'Illustrative delay cost (USD): '+(plan.result.shift?.delayCost??'Unknown'),
    'Analysis fingerprint: '+plan.fingerprint];
  return {type:'doc',version:1,content:lines.map(text=>({type:'paragraph',content:[{type:'text',text}]}))};
}

export function createConfiguredJiraActions({store,checkAdmin,diagnose,canWrite,claim,io,demoInput,analyze,products,auditOutcome,now=()=>new Date()}) {
  async function authorize(req) {
    if (typeof req?.context?.accountId !== 'string' || !req.context.accountId || await checkAdmin() !== true)
      return fail('FORBIDDEN','Jira administrator access is required.');
    return null;
  }
  async function getPlan(req) {
    const draft=await store.load();
    if (draft.state!=='DRAFT' || !draft.config || (req.payload.expectedRevision!==undefined&&draft.revision!==req.payload.expectedRevision)) return stale();
    const issueKey=req.context?.extension?.issue?.key;
    if (!Object.values(draft.config.jira.tasks).includes(issueKey)) return unavailable();
    const diagnostics=await diagnose(draft.config);
    if (diagnostics.jiraReady !== true) return unavailable();
    const plan=await buildConfiguredActionPlan(draft,issueKey,{readIssue:io.readIssue,demoInput,analyze});
    if(products)plan.actions.push(...configuredProductActions(plan,diagnostics.optional));
    if ((await store.load()).revision!==draft.revision) return stale();
    return {ok:true,plan};
  }
  function validPayload(payload,keys) {
    return payload && typeof payload==='object' && !Array.isArray(payload) &&
      Object.keys(payload).length===keys.length && keys.every(k=>Object.hasOwn(payload,k)) &&
      Number.isSafeInteger(payload.expectedRevision) && payload.expectedRevision>0;
  }
  return {
    async prepare(req) {
      try {
        if(typeof req?.context?.accountId!=='string'||!req.context.accountId)
          return fail('FORBIDDEN','Authenticated Jira context required.');
        if(!(req.payload&&Object.keys(req.payload).length===0)&&!validPayload(req.payload,['expectedRevision']))return unavailable();
        let admin=false;try{admin=await checkAdmin()===true}catch{/* read-only preview */}
        const state=await getPlan(req);if(!state.ok)return state;
        const p=state.plan;
        return {ok:true,actionPlan:{revision:p.revision,fingerprint:p.fingerprint,issueKey:p.issueKey,
          status:p.result.status,currency:demoInput.currency,riskSummary:{worstOutageMin:Math.max(0,...p.result.scenarioResults.map(s=>s.outageMin)),shift:p.result.shift??null,question:p.result.question??null},actions:p.actions.map(({sourceVersion,...action})=>({...action,enabled:admin&&(action.readOnly===true||canWrite(req.context,p.config,action.kind)===true)})),
          writesEnabled:admin&&canWrite(req.context,p.config)===true}};
      } catch {return unavailable();}
    },
    async execute(req) {
      let claimed=false, operation, writeStarted=false;
      const run=async()=>{
      try {
        const denied=await authorize(req);if(denied)return denied;
        const payload=req.payload;
        if(!validPayload(payload,['expectedRevision','fingerprint','actionId','confirmed']) ||
          payload.confirmed!==true || typeof payload.actionId!=='string' ||
          !/^[a-f0-9]{64}$/.test(payload.fingerprint))return unavailable();
        // Check deployment and configured site before expensive diagnostics or writes.
        const draft=await store.load();
        if(draft.state!=='DRAFT'||!draft.config||draft.revision!==payload.expectedRevision)return stale();
        if(payload.actionId!=='assets'&&canWrite(req.context,draft.config)!==true)return fail('WRITES_DISABLED','Configured writes are disabled outside the explicitly allowlisted development sandbox.');
        const state=await getPlan(req);if(!state.ok)return state;
        const p=state.plan;
        if(p.fingerprint!==payload.fingerprint)return stale();
        const action=p.actions.find(a=>a.id===payload.actionId);
        if(!action)return unavailable();
        if(action.kind==='ASSETS'){
          const outcome=await products.assets(p);
          if((await store.load()).revision!==p.revision)return stale();
          return outcome;
        }
        if(canWrite(req.context,p.config,action.kind)!==true)return fail('WRITES_DISABLED','Product destination is not allowlisted for sandbox writes.');
        let linkType;
        if(action.kind==='LINK'){
          linkType=await io.readRelatesType();
          if(!linkType)return unavailable();
          const existing=await io.findLink(p.issueKey,action.target,linkType);
          if(existing)return {ok:true,alreadyLinked:true,linkId:existing};
        }
        // Installation-scoped permanent claim prevents replay of the same action/snapshot.
        // Never automatically retry an uncertain Jira write; check Jira first.
        operation=hash(productOperationIdentity(p,action));
        const auditMetadata={revision:p.revision,issueKey:p.issueKey,kind:action.kind,
          actorRef:hash({domain:'CW_ACTION_ACTOR_V1',accountId:req.context.accountId}),
          attemptedAt:now().toISOString()};
        if(await claim(operation,auditMetadata)!==true)return fail('ACTION_ALREADY_ATTEMPTED','This action was already attempted. Check Jira before preparing a new plan.');
        claimed=true;
        const fresh=await getPlan(req);
        if(!fresh.ok)return fresh;
        if(fresh.plan.fingerprint!==p.fingerprint || !fresh.plan.actions.some(a=>a.id===action.id) ||
          canWrite(req.context,fresh.plan.config,action.kind)!==true)return stale();
        writeStarted=true;
        if(action.kind==='JSM')return await products.jsm(p);
        if(action.kind==='CONFLUENCE')return await products.confluence(p);
        if(action.kind==='COMMENT'){
          const id=await io.addComment(p.issueKey,commentBody(p));
          if(!id)throw Error('Unverified comment');
          return {ok:true,kind:'COMMENT',commentId:id};
        }
        if(action.kind==='LINK'){
          await io.createLink(p.issueKey,action.target,linkType);
          const id=await io.findLink(p.issueKey,action.target,linkType);
          if(!id)throw Error('Unverified link');
          return {ok:true,kind:'LINK',linkId:id};
        }
        if(action.kind==='SHIFT'){
          const b=p.config.jira, f=b.fields;
          await io.updateDates(p.issueKey,{[f.plannedStart]:action.newStart.replace(/Z$/,'+0000'),
            [f.plannedEnd]:action.newEnd.replace(/Z$/,'+0000')});
          const updated=await io.readIssue(p.issueKey,fieldsFor(b));
          const task={key:p.issueKey,jobId:Object.keys(b.tasks).find(k=>b.tasks[k]===p.issueKey)};
          parseMaintenanceJob(updated,task,{projectKey:b.projectKey,fieldIds:f,demoInput});
          if(parseJiraTime(updated.fields[f.plannedStart])!==parseJiraTime(action.newStart)||
             parseJiraTime(updated.fields[f.plannedEnd])!==parseJiraTime(action.newEnd))throw Error('Unverified update');
          return {ok:true,kind:'SHIFT',issueKey:p.issueKey};
        }
        return unavailable();
      } catch {
        return claimed?fail('ACTION_OUTCOME_UNKNOWN','Action outcome unavailable. Check Jira before retrying.'):unavailable();
      }
      };
      const result=await run();
      if(!claimed||!auditOutcome)return result;
      const status=!writeStarted?'NOT_EXECUTED':result.ok?(result.kind==='JSM'&&!result.linked?'PARTIAL':'CONFIRMED'):'OUTCOME_UNKNOWN';
      try{
        await auditOutcome(operation,{status,completedAt:now().toISOString()});
        return {...result,auditStatus:status};
      }catch{
        // Never retry a product write or report failure purely because logging failed.
        return {...result,auditStatus:'OUTCOME_RECORD_UNAVAILABLE'};
      }
    }
  };
}

