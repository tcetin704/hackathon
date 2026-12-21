// Read-only presentation contract. Never generates an action fingerprint or write authorization.
export function createRiskWorkspace(input, result, analyze) {
  const compact = analysis => ({status:analysis.status,scenarios:analysis.scenarioResults.map(s=>({
    scenarioId:s.scenarioId,outageMin:s.outageMin,outages:s.outages.map(o=>({
      startMin:o.startMin,endMin:o.endMin,activeJobIds:[...o.activeJobIds],
      witnessJobIds:[...o.witnessJobIds],failedPathIds:[...o.failedPathIds],survivingPathIds:[...o.survivingPathIds]
    }))
  }))});
  const jobView=j=>({id:j.id,issueKey:j.issueKey,startMin:j.startMin,durationMin:j.durationMin,maxDelayMin:j.maxDelayMin,delayCostPerMin:j.delayCostPerMin,sourceVersion:j.sourceVersion,affectedResourceIds:[...j.affectedResourceIds]});
  let proposal=null;
  if(result.shift?.modelVerified===true && input.coverageComplete===true){
    const move=result.shift;
    const jobs=input.jobs.map(j=>({...j,startMin:j.id===move.jobId?move.newStartMin:j.startMin,maxDelayMin:0}));
    const after=analyze({...input,jobs});
    // Recheck exact proposed schedule in every modeled scenario. Do not present an unverified comparison as safe.
    const ids=new Set(input.scenarios.map(s=>s.id));
    const verified=after.status==='SAFE_IN_MODEL' && after.scenarioResults.length===ids.size &&
      after.scenarioResults.every(s=>ids.has(s.scenarioId)&&s.outageMin===0);
    if(verified)proposal={jobId:move.jobId,oldStartMin:move.oldStartMin,newStartMin:move.newStartMin,
      delayMin:move.delayMin,delayCost:move.delayCost,jobs:jobs.map(jobView),...compact(after)};
  }
  return {horizonStart:input.horizonStart,horizonMin:input.horizonMin,stepMin:input.stepMin,currency:input.currency,
    coverageComplete:input.coverageComplete,jobs:input.jobs.map(jobView),
    topology:input.scenarios.map(s=>({id:s.id,name:s.name,paths:s.paths.map(p=>({id:p.id,name:p.name,resourceIds:[...p.resourceIds]}))})),
    current:compact(result),proposal,question:result.question??null,
    evidence:input.evidence.map(e=>({id:e.id,title:e.title,status:e.status,observedAt:e.observedAt,lastTopologyChangeAt:e.lastTopologyChangeAt})),
    warnings:[...result.warnings]};
}
