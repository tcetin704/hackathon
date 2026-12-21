/** Create independent, read-only scenarios from the bundled sample. */
export function buildGuidedDemo(base,mode='conflict'){
  const input=structuredClone(base);
  if(mode==='conflict')return input;
  if(mode==='resolved'){
    const job=input.jobs.find(j=>j.id==='J102');
    if(!job)throw Error('Sample maintenance job missing.');
    job.startMin=105;
    return input;
  }
  if(mode==='unknown'){input.coverageComplete=false;return input;}
  throw Error('Unknown guided scenario.');
}
