// Portable synthetic demo: Jira entity properties, not Jira custom fields.
// Entity properties are editable by authorized Jira users; all values are
// re-read and validated and must never be treated as live network evidence.
export const DEMO_PROPERTY_KEY='cutwitness.synthetic-maintenance.v1';
export const DEMO_PROPERTY_FIELDS=Object.freeze(Object.fromEntries(
  ['jobId','plannedStart','plannedEnd','resources','maxDelay','delayCost'].map(k=>[k,'cw.demo.'+k])
));
export function propertyFieldIds(fields) {
  return Object.values(DEMO_PROPERTY_FIELDS).every(id=>fields.includes(id));
}
export function attachDemoProperty(issue, property) {
  if(property?.key!==DEMO_PROPERTY_KEY || property.value?.version!==1 ||
    property.value?.synthetic!==true || !issue?.fields) throw Error('Synthetic maintenance property missing.');
  const v=property.value;
  return {...issue,fields:{...issue.fields,...Object.fromEntries(
    Object.entries(DEMO_PROPERTY_FIELDS).map(([name,id])=>[id,v[name]])
  )}};
}
export function makeDemoProperty(job,demoInput) {
  const start=Date.parse(demoInput.horizonStart)+job.startMin*60000;
  return {version:1,synthetic:true,jobId:job.id,plannedStart:new Date(start).toISOString(),
    plannedEnd:new Date(start+job.durationMin*60000).toISOString(),resources:job.affectedResourceIds.join(','),
    maxDelay:job.maxDelayMin,delayCost:job.delayCostPerMin??null};
}
