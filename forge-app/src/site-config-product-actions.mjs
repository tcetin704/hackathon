// Configured product operations: all destination IDs come from the validated saved binding.
const id = v => /^[1-9][0-9]*$/.test(String(v));
const key = v => typeof v==='string' && /^[A-Z][A-Z0-9_]{1,29}-[1-9][0-9]*$/.test(v);
const same = (v,expected) => v===expected || (Number.isSafeInteger(v)&&String(v)===expected);
const escape = value => String(value??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function productWriteAllowed(config,kind,env){
  if(kind==='JSM')return !!config.jsm &&
    config.jsm.serviceDeskId===env.CW_SANDBOX_JSM_DESK_ID &&
    config.jsm.requestTypeId===env.CW_SANDBOX_JSM_REQUEST_TYPE_ID;
  if(kind==='CONFLUENCE')return !!config.confluence &&
    config.confluence.spaceId===env.CW_SANDBOX_CONFLUENCE_SPACE_ID &&
    config.confluence.parentPageId===env.CW_SANDBOX_CONFLUENCE_PARENT_ID;
  return true;
}
export function configuredProductActions(plan,optional={}){
  const actions=[];
  if(plan.config.jsm && optional.jsm==='PASS' && plan.result.question?.evidenceId==='E-001' &&
     plan.result.status!=='SAFE_IN_MODEL')
    actions.push({id:'jsm',kind:'JSM',target:'Service desk '+plan.config.jsm.serviceDeskId+' / request type '+plan.config.jsm.requestTypeId});
  if(plan.config.confluence && optional.confluence==='PASS')
    actions.push({id:'confluence',kind:'CONFLUENCE',target:'Space '+plan.config.confluence.spaceId+' / parent '+plan.config.confluence.parentPageId});
  if(plan.config.assets && optional.assets==='PASS')
    actions.push({id:'assets',kind:'ASSETS',target:'Schema '+plan.config.assets.schemaId+' / type '+plan.config.assets.objectTypeId,readOnly:true});
  return actions;
}
export function productOperationIdentity(p,a){
  // One verification request per configured synthetic service/evidence/horizon, even when Jira changes.
  if(a.kind==='JSM')return {kind:a.kind,jsm:p.config.jsm,project:p.config.jira.projectKey,
    serviceId:p.serviceId,horizon:p.horizonStart,evidence:p.result.question.evidenceId};
  return {fingerprint:p.fingerprint,action:a.id};
}
export function createConfiguredProductOperations(io){
  return {
    async jsm(p){
      const b=p.config.jsm,q=p.result.question;
      const created=await io.createRequest({
        serviceDeskId:b.serviceDeskId,requestTypeId:b.requestTypeId,requestFieldValues:{
          summary:'CutWitness - Verify network evidence '+q.evidenceId,
          description:['Synthetic demonstration only. No maintenance approval or network safety guarantee.',
            'Source: '+p.issueKey,'Evidence: '+q.evidenceId,q.question,
            'Verification cost (USD): '+(q.verificationCost??'Unknown'),
            'Alternative delay cost (USD): '+(q.alternativeDelayCost??'Unknown'),
            'Horizon: '+p.horizonStart,'Analysis fingerprint: '+p.fingerprint].join('\n')
        }
      });
      if(!key(created?.issueKey)||Object.values(p.config.jira.tasks).includes(created.issueKey))throw Error('Invalid request identity');
      const verified=await io.readRequest(created.issueKey);
      if(verified?.issueKey!==created.issueKey||!same(verified.serviceDeskId,b.serviceDeskId)||
        !same(verified.requestTypeId,b.requestTypeId))throw Error('Request verification failed');
      // Provenance is optional for legacy/mocked adapters. A failed provenance
      // write does not retry creation or pretend that Graph can trust the request.
      let provenanceUnavailable=false;
      if(io.recordVerification){
        try{await io.recordVerification(p,verified);}
        catch{provenanceUnavailable=true;}
      }
      let linked=false;
      try {
        const type=await io.readRelatesType();
        if(type){
          if(!await io.findLink(p.issueKey,created.issueKey,type))await io.createLink(p.issueKey,created.issueKey,type);
          linked=!!await io.findLink(p.issueKey,created.issueKey,type);
        }
      }catch{ /* request created; report link failure, never retry creation automatically */ }
      return {ok:true,kind:'JSM',requestKey:created.issueKey,linked,...(provenanceUnavailable?{verificationGraphStatus:'PROVENANCE_UNAVAILABLE'}:{})};
    },
    async confluence(p){
      const b=p.config.confluence,title='CutWitness Risk Report - '+p.issueKey+' - '+p.fingerprint;
      const result=p.result;
      const content='<p><strong>Synthetic demonstration only. No maintenance approval or live network safety guarantee.</strong></p>'+
        '<h2>Risk summary</h2><p>'+escape(result.status)+'</p><p>Horizon: '+escape(p.horizonStart)+'</p>'+
        '<h2>Maintenance records</h2><ul>'+p.jobs.map(j=>'<li>'+escape(j.issueKey)+' / '+escape(j.id)+
          ': '+escape(j.startMin)+' start min, '+escape(j.durationMin)+' duration min; '+escape(j.affectedResourceIds.join(', '))+'</li>').join('')+'</ul>'+
        '<h2>Scenario analysis</h2><ul>'+result.scenarioResults.map(s=>'<li>'+escape(s.scenarioId)+': '+escape(s.outageMin)+' modeled outage minutes</li>').join('')+'</ul>'+
        '<h2>Evidence and recommendation</h2><p>'+escape(result.question?.question??'No verification question')+'</p>'+
        '<p>'+escape(result.shift?'Delay '+result.shift.jobId+' by '+result.shift.delayMin+' minutes':'No schedule change proposed')+'</p>'+
        '<p>Illustrative verification cost (USD): '+escape(result.question?.verificationCost??'Unknown')+'</p>'+
        '<p>Illustrative delay cost (USD): '+escape(result.shift?.delayCost??'Unknown')+'</p>'+
        '<h2>Warnings</h2><ul>'+result.warnings.map(w=>'<li>'+escape(w)+'</li>').join('')+'</ul>'+
        '<p>Analysis fingerprint: '+escape(p.fingerprint)+'</p>';
      const created=await io.createPage({spaceId:b.spaceId,parentId:b.parentPageId,status:'current',title,
        body:{representation:'storage',value:content}});
      if(!id(created?.id))throw Error('Invalid page identity');
      const page=await io.readPage(String(created.id));
      if(!same(page?.id,String(created.id))||!same(page.spaceId,b.spaceId)||!same(page.parentId,b.parentPageId)||
        page.title!==title||page.status!=='current'||!page.body?.storage?.value?.includes(p.fingerprint))
        throw Error('Page verification failed');
      return {ok:true,kind:'CONFLUENCE',pageId:String(page.id)};
    },
    async assets(p){
      const b=p.config.assets,ws=await io.readWorkspaces(),workspace=ws?.values?.[0]?.workspaceId;
      if(!Array.isArray(ws?.values)||ws.values.length!==1||ws.isLastPage!==true||typeof workspace!=='string'||!uuid.test(workspace))
        throw Error('Ambiguous workspace');
      const type=await io.readObjectType(workspace,b);
      if(type?.workspaceId!==workspace||!same(type.id,b.objectTypeId)||!same(type.objectSchemaId,b.schemaId)||type.abstractObjectType!==false)
        throw Error('Unexpected object type');
      const data=await io.queryAssets(workspace,'objectSchemaId = '+b.schemaId+' AND objectTypeId = '+b.objectTypeId);
      if(!Array.isArray(data?.values)||data.values.length>50||data.isLast===false||data.isLast==='false'||
        !(data.isLast===true||data.isLast==='true'||(Number.isSafeInteger(data.total)&&data.total===data.values.length))||
        (Number.isSafeInteger(data.total)&&data.total!==data.values.length))throw Error('Incomplete inventory');
      const objects=data.values;
      if(objects.some(o=>!id(o?.id)||!key(o.objectKey)||typeof o.label!=='string'||!same(o.objectType?.id,b.objectTypeId)||
        (o.workspaceId!=null&&o.workspaceId!==workspace))||new Set(objects.map(o=>String(o.id))).size!==objects.length)
        throw Error('Unexpected inventory');
      const checks=p.jobs.flatMap(j=>[...new Set(j.affectedResourceIds)].map(resourceId=>{
        const matches=objects.filter(o=>o.label===resourceId);
        return {issueKey:j.issueKey,resourceId,status:matches.length===1?'MATCHED':matches.length===0?'MISSING':'AMBIGUOUS',
          matchCount:matches.length};
      }));
      return {ok:true,kind:'ASSETS',readOnly:true,status:checks.every(c=>c.status==='MATCHED')?'MATCHED':'ISSUES_FOUND',checks};
    }
  };
}

