import {DEMO_PROPERTY_KEY,DEMO_PROPERTY_FIELDS,makeDemoProperty} from './site-demo-property.mjs';
import {validateSiteConfig} from './site-config.mjs';
import {parseMaintenanceJob} from './jira-maintenance-input.mjs';
const failure=(code,message,extra={})=>({ok:false,error:{code,message},...extra});
const projectPattern=/^[A-Z][A-Z0-9_]{1,29}$/;
const issuePattern=/^[A-Z][A-Z0-9_]{1,29}-[1-9][0-9]{0,19}$/;
const idPattern=/^[1-9][0-9]{0,19}$/;
const names={J101:'Route A maintenance',J102:'Route B maintenance',J103:'Route C maintenance'};
const labels=['cutwitness-demo','cutwitness-maintenance'];

export function createPortableDemoSetup({store,checkAdmin,allowSetup,readCurrent,canCreate,claim,createIssue,readIssue,diagnose,demoInput}) {
  async function plan(req) {
    const key=req?.context?.extension?.issue?.key;
    if(!req?.context?.accountId||!issuePattern.test(key??'')||await checkAdmin()!==true)
      return failure('FORBIDDEN','Jira administrator access is required.');
    const saved=await store.load();
    if(saved.state!=='UNCONFIGURED'||saved.revision!==0||await allowSetup()!==true)
      return failure('SETUP_DISABLED','Automatic setup is available only on an unconfigured independent site.');
    const current=await readCurrent(key);
    const projectKey=current?.fields?.project?.key;
    const issueTypeId=current?.fields?.issuetype?.id;
    if(current?.key!==key||!projectPattern.test(projectKey??'')||!key.startsWith(projectKey+'-')||
      !idPattern.test(issueTypeId??'')||current?.fields?.issuetype?.subtask!==false||
      (current.fields.issuetype.hierarchyLevel!==undefined&&current.fields.issuetype.hierarchyLevel!==0))
      return failure('INVALID_PROJECT','Open a normal task in a test Jira project to start setup.');
    if(await canCreate(projectKey)!==true) return failure('CREATE_DENIED','Create issue permission is required in this project.');
    return {ok:true,setup:{projectKey,issueTypeId,issueTypeName:String(current.fields.issuetype.name??'Task'),issueCount:3}};
  }
  return {
    preview:async req=>{
      try{if(Object.keys(req?.payload??{}).length)return failure('INVALID_INPUT','Invalid setup request.');return await plan(req);}
      catch{return failure('SETUP_FAILED','Could not verify the test project and permissions.');}
    },
    provision:async req=>{
      let created=[];
      try{
        const p=req?.payload;
        if(!p||Object.keys(p).sort().join(',')!=='confirmed,issueTypeId,projectKey'||p.confirmed!==true)
          return failure('CONFIRMATION_REQUIRED','Confirm creating three synthetic tasks in the test project.');
        const checked=await plan(req);if(!checked.ok)return checked;
        if(p.projectKey!==checked.setup.projectKey||p.issueTypeId!==checked.setup.issueTypeId)
          return failure('PROJECT_CHANGED','The selected project changed. Review the setup again.');
        // Installation-wide atomic claim: never automatically retry a potentially
        // partially completed write or create duplicate demo issues after a timeout.
        if(await claim()!==true)return failure('SETUP_ALREADY_ATTEMPTED','Setup was already attempted. Check the test project before retrying.');
        const results=await Promise.allSettled(demoInput.jobs.map(async job=>{
          const v=makeDemoProperty(job,demoInput);
          const summary='[SYNTHETIC] '+job.id+' - '+names[job.id];
          const description={type:'doc',version:1,content:[{type:'paragraph',content:[{type:'text',
            text:'CutWitness demo only. '+v.resources+' | '+v.plannedStart+' – '+v.plannedEnd+' | Max delay '+v.maxDelay+' min | Example USD '+v.delayCost+'/min. Not a live maintenance request.'}]}]};
          const issue=await createIssue({fields:{project:{key:p.projectKey},issuetype:{id:p.issueTypeId},summary,description,labels},properties:[{key:DEMO_PROPERTY_KEY,value:v}]});
          if(!issuePattern.test(issue?.key??'')||!issue.key.startsWith(p.projectKey+'-'))throw Error('Unverified issue creation');
          return {jobId:job.id,key:issue.key};
        }));
        created=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
        if(results.some(r=>r.status==='rejected'))return failure('SETUP_PARTIAL','Some demo records could not be confirmed. Check the project; automatic retries are disabled.',{created});
        const config=validateSiteConfig({version:2,jira:{projectKey:p.projectKey,fields:DEMO_PROPERTY_FIELDS,
          tasks:Object.fromEntries(created.map(x=>[x.jobId,x.key]))},jsm:null,confluence:null,assets:null});
        // Read actual records, including property values, before publishing any binding.
        await Promise.all(created.map(async task=>parseMaintenanceJob(await readIssue(task.key,
          ['project','labels','updated',...Object.values(DEMO_PROPERTY_FIELDS)]),task,
          {fieldIds:config.jira.fields,projectKey:p.projectKey,demoInput})));
        const diagnostics=await diagnose(config);
        if(diagnostics.bindingsReady!==true)return failure('SETUP_INVALID','Demo tasks were created but their binding checks failed.',{created,diagnostics});
        const draft=await store.append(config,0);
        return {ok:true,draft,diagnostics,created};
      }catch{return failure('SETUP_FAILED','Setup could not be confirmed. Check the test project; do not create duplicates.',{created});}
    }
  };
}
