/** InventorySync: bounded, pure inventory ingestion and evidence freshness.
 * No credentials, network requests, discovery, or Forge dependencies. */
import type { GraphNode, GraphLink, GraphMaintenanceInput } from './graph';

export const INVENTORY_LIMITS = Object.freeze({ nodes: 5000, links: 10000,
  interfaceRecords: 50000, textLength: 4_000_000, idLength: 80, resources: 128 });
export type InventorySource = 'JSON' | 'CSV' | 'NETBOX';
export interface InventoryMetadata {
  snapshotId: string; // immutable version allocated by trusted server
  scopeId: string; // same serviceId used by the engine
  capturedAt: string;
  sourceComplete: boolean; // all scoped records/pages successfully retrieved
  coverageAttested: boolean; // authorized operator attests this service model
}
export interface InventoryLink extends GraphLink {
  lastChangedAt: string | null;
  physicalVerifiedAt: string | null;
}
export interface InventorySnapshot extends InventoryMetadata {
  source: InventorySource;
  nodes: GraphNode[];
  links: InventoryLink[];
}
export type InventoryErrorCode = 'INVALID_INPUT' | 'LIMIT_EXCEEDED' | 'STALE_INPUT';
export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  constructor(code: InventoryErrorCode, message: string) {
    super(message); this.name = 'InventoryError'; this.code = code;
  }
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InventoryError('INVALID_INPUT', message);
}
function limit(ok: unknown, message: string): asserts ok {
  if (!ok) throw new InventoryError('LIMIT_EXCEEDED', message);
}
type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === 'string' && x.trim() === x &&
  x.length > 0 && x.length <= INVENTORY_LIMITS.idLength;
const cmp = (a: string,b: string) => a < b ? -1 : a > b ? 1 : 0;
const byId = (a:{id:string}, b:{id:string}) => cmp(a.id,b.id);
function time(x: unknown): x is string {
  // Strict civil date/time with explicit timezone. Reject normalized invalid dates.
  if (typeof x !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.exec(x);
  if (!m || !Number.isFinite(Date.parse(x))) return false;
  const [y,mo,d,h,min,s]=m.slice(1,7).map(Number);
  const leap=y%4===0&&(y%100!==0||y%400===0);
  return mo>=1&&mo<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][mo-1]&&h<=23&&min<=59&&s<=59;
}
function resources(x:unknown): string[] {
  if(x===undefined) return [];
  check(Array.isArray(x),'Invalid resource IDs.');
  limit(x.length<=INVENTORY_LIMITS.resources,'Too many resources.');
  check(Array.from(x).every(id),'Invalid resource IDs.');
  check(new Set(x).size===x.length,'Duplicate resource ID.');
  return [...x].sort(cmp);
}
function metadata(x:unknown): InventoryMetadata {
  check(obj(x)&&id(x.snapshotId)&&id(x.scopeId)&&time(x.capturedAt)&&
    typeof x.sourceComplete==='boolean'&&typeof x.coverageAttested==='boolean','Invalid inventory metadata.');
  return {snapshotId:x.snapshotId,scopeId:x.scopeId,capturedAt:new Date(x.capturedAt).toISOString(),
    sourceComplete:x.sourceComplete,coverageAttested:x.coverageAttested};
}
function timestamp(x:unknown):string|null {
  check(x===null||time(x),'Expected timestamp with explicit timezone, or null.');
  return x===null?null:new Date(x).toISOString();
}
/** Validate and recreate a canonical, JSON-serializable snapshot. */
export function normalizeInventory(x:unknown): InventorySnapshot {
  check(obj(x),'Inventory must be an object.');
  const meta=metadata(x);
  check(x.source==='JSON'||x.source==='CSV'||x.source==='NETBOX','Unknown inventory source.');
  check(Array.isArray(x.nodes)&&Array.isArray(x.links),'Missing inventory arrays.');
  limit(x.nodes.length<=INVENTORY_LIMITS.nodes&&x.links.length<=INVENTORY_LIMITS.links,'Inventory record limit exceeded.');
  const nodes:GraphNode[]=Array.from(x.nodes,n=>{
    check(obj(n)&&id(n.id)&&id(n.name),'Invalid inventory node.');
    return {id:n.id,name:n.name,resourceIds:resources(n.resourceIds)};
  }).sort(byId);
  const ids=new Set(nodes.map(n=>n.id));
  check(ids.size===nodes.length,'Duplicate inventory node.');
  const links:InventoryLink[]=Array.from(x.links, (l): InventoryLink => {
    check(obj(l)&&id(l.id)&&id(l.from)&&id(l.to)&&l.from!==l.to&&
      ids.has(l.from)&&ids.has(l.to),'Invalid inventory link endpoints.');
    check(l.direction==='DIRECTED'||l.direction==='BIDIRECTIONAL','Invalid inventory link direction.');
    const [from,to]=l.direction==='BIDIRECTIONAL'&&cmp(l.from,l.to)>0?[l.to,l.from]:[l.from,l.to];
    const lastChangedAt=timestamp(l.lastChangedAt);
    const physicalVerifiedAt=timestamp(l.physicalVerifiedAt);
    check([lastChangedAt,physicalVerifiedAt].every(t=>t===null||Date.parse(t)<=Date.parse(meta.capturedAt)),
      'Link timestamps cannot postdate inventory capture.');
    return {id:l.id,from,to,direction:l.direction,resourceIds:resources(l.resourceIds),lastChangedAt,physicalVerifiedAt};
  }).sort(byId);
  check(new Set(links.map(l=>l.id)).size===links.length,'Duplicate inventory link.');
  return {...meta,source:x.source,nodes,links};
}
export function importInventoryJson(text:string):InventorySnapshot {
  check(typeof text==='string','JSON data must be text.');
  limit(text.length<=INVENTORY_LIMITS.textLength,'JSON exceeds size limit.');
  let data:unknown;
  try {data=JSON.parse(text.replace(/^\uFEFF/,''));}
  catch {throw new InventoryError('INVALID_INPUT','Invalid inventory JSON.');}
  return normalizeInventory(data);
}
const CSV_HEADER=['kind','id','name','from','to','direction','resourceIds','lastChangedAt','physicalVerifiedAt'];
function csvRows(raw:string):string[][] {
  check(typeof raw==='string','CSV data must be text.');
  limit(raw.length<=INVENTORY_LIMITS.textLength,'CSV exceeds size limit.');
  const text=raw.replace(/^\uFEFF/,'');
  const rows:string[][]=[]; let row:string[]=[],field='',state:'start'|'plain'|'quoted'|'closed'='start';
  const pushField=()=>{row.push(field);field='';state='start';limit(row.length<=CSV_HEADER.length,'Too many CSV columns.');};
  const pushRow=()=>{pushField();if(row.some(v=>v!==''))rows.push(row);row=[];
    limit(rows.length<=INVENTORY_LIMITS.nodes+INVENTORY_LIMITS.links+1,'Too many CSV rows.');};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(state==='quoted'){
      if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else state='closed';}
      else field+=c;
    } else if(c===',')pushField();
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;pushRow();}
    else if(c==='"'){check(state==='start','Unexpected CSV quote.');state='quoted';}
    else {check(state!=='closed','Unexpected text after CSV quote.');field+=c;state='plain';}
  }
  check(state!=='quoted','Unterminated CSV quoted field.');
  if(row.length||field||state!=='start')pushRow();
  return rows;
}
export function importInventoryCsv(text:string,meta:InventoryMetadata):InventorySnapshot {
  const rows=csvRows(text);
  check(rows.length>0&&JSON.stringify(rows[0])===JSON.stringify(CSV_HEADER),'Unexpected CSV header.');
  const nodes:Obj[]=[],links:Obj[]=[];
  for(const row of rows.slice(1)){
    check(row.length===CSV_HEADER.length,'Unexpected CSV column count.');
    const [kind,id,name,from,to,direction,res,changed,verified]=row;
    const resourceIds=res===''?[]:res.split(';').map(x=>x.trim());
    if(kind==='node'){
      check(!from&&!to&&!direction&&!changed&&!verified,'Unexpected node columns.');
      nodes.push({id,name,resourceIds});
    } else {
      check(kind==='link'&&!name,'Invalid CSV row kind or link name.');
      links.push({id,from,to,direction,resourceIds,lastChangedAt:changed||null,physicalVerifiedAt:verified||null});
    }
  }
  return normalizeInventory({...metadata(meta),source:'CSV',nodes,links});
}
/** A transport must fetch all pages. These are collected REST list records,
 * not a raw first-page envelope. No URL, token, or external request here. */
export interface NetBoxRecords { devices:unknown[]; interfaces:unknown[]; cables:unknown[] }
export interface ImportWarning { code:'UNSUPPORTED_RECORD'|'PHYSICAL_DATA_MISSING'; recordId:string }
export interface NetBoxImportResult { snapshot:InventorySnapshot; warnings:ImportWarning[] }
const nbId=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
function recordList(x:unknown,max:number,label:string):Obj[]{
  check(Array.isArray(x),label+' must be collected records.');
  limit(x.length<=max,label+' exceeds record limit.');
  const seen=new Set<number>();
  return Array.from(x,r=>{
    check(obj(r)&&nbId(r.id), 'Invalid '+label+' record ID.');
    check(!seen.has(r.id),'Duplicate '+label+' record.');seen.add(r.id); return r;
  });
}
function status(x:unknown):unknown {return obj(x)?x.value:x;}
function termination(x:unknown):number|null {
  if(!Array.isArray(x)||x.length!==1||!obj(x[0])||x[0].object_type!=='dcim.interface')return null;
  return nbId(x[0].object_id)?x[0].object_id:null;
}
export function importNetBoxRecords(records:NetBoxRecords,meta:InventoryMetadata):NetBoxImportResult {
  check(obj(records),'NetBox records missing.');
  const m=metadata(meta);
  const devices=recordList(records.devices,INVENTORY_LIMITS.nodes,'devices');
  const interfaces=recordList(records.interfaces,INVENTORY_LIMITS.interfaceRecords,'interfaces');
  const cables=recordList(records.cables,INVENTORY_LIMITS.links,'cables');
  const warnings:ImportWarning[]=[];
  const nodes:GraphNode[]=[], links:InventoryLink[]=[];
  const active=new Set<number>(), endpoints=new Map<number,number>();
  const warn=(code:ImportWarning['code'],recordId:string)=>warnings.push({code,recordId});
  for(const d of devices){
    const key='nb-device-'+d.id;
    if(status(d.status)!=='active'||!id(d.name)){
      warn('UNSUPPORTED_RECORD',key);continue;
    }
    active.add(d.id as number);nodes.push({id:key,name:d.name});
  }
  for(const i of interfaces){
    const device=obj(i.device)?i.device.id:i.device;
    if(!nbId(device)||!active.has(device)||i.enabled!==true)continue;
    endpoints.set(i.id as number,device);
  }
  for(const c of cables){
    const key='nb-cable-'+c.id;
    const a=termination(c.a_terminations), b=termination(c.b_terminations);
    const from=a===null?undefined:endpoints.get(a),to=b===null?undefined:endpoints.get(b);
    // NetBox uses connected for cables. Retain active for the original fixtures.
    const state=status(c.status);
    if((state!=='connected'&&state!=='active')||from===undefined||to===undefined||from===to){
      warn('UNSUPPORTED_RECORD',key);continue;
    }
    // These custom fields are a RouteGuard integration convention, not native NetBox fields.
    const cf=obj(c.custom_fields)?c.custom_fields:{};
    const ids=cf.routeguard_srlg_ids;
    const verified=cf.routeguard_physical_verified_at;
    const changed=c.last_updated;
    let rs:string[]=[];
    if(Array.isArray(ids)&&ids.length<=INVENTORY_LIMITS.resources&&Array.from(ids).every(id)&&new Set(ids).size===ids.length)
      rs=resources(ids);
    const verifiedAt=time(verified)&&Date.parse(verified)<=Date.parse(m.capturedAt)?verified:null;
    const changedAt=time(changed)&&Date.parse(changed)<=Date.parse(m.capturedAt)?changed:null;
    if(!rs.length||!verifiedAt||!changedAt)warn('PHYSICAL_DATA_MISSING',key);
    links.push({id:key,from:'nb-device-'+from,to:'nb-device-'+to,direction:'BIDIRECTIONAL',
      resourceIds:rs,physicalVerifiedAt:verifiedAt,lastChangedAt:changedAt});
  }
  const snapshot=normalizeInventory({...m,source:'NETBOX',
    sourceComplete:m.sourceComplete&&!warnings.some(w=>w.code==='UNSUPPORTED_RECORD'),nodes,links});
  warnings.sort((a,b)=>cmp(a.recordId,b.recordId)||cmp(a.code,b.code));
  return {snapshot,warnings};
}
export interface InventoryPolicy {
  asOf:string;
  maxSnapshotAgeMin:number;
  maxPhysicalAgeMin:number;
}
export type InventoryFindingCode = 'SOURCE_INCOMPLETE'|'COVERAGE_UNATTESTED'|'SNAPSHOT_STALE'|
  'PHYSICAL_MISSING'|'PHYSICAL_STALE'|'UNMAPPED_JOB_RESOURCE'|'EMPTY_TOPOLOGY';
export interface InventoryFinding { code:InventoryFindingCode; linkId?:string; jobId?:string; resourceId?:string }
export interface InventoryAssessment { snapshotId:string; coverageComplete:boolean; findings:InventoryFinding[] }
export function assessInventory(snapshot:InventorySnapshot,policy:InventoryPolicy):InventoryAssessment {
  const s=normalizeInventory(snapshot);
  check(obj(policy)&&time(policy.asOf)&&Number.isSafeInteger(policy.maxSnapshotAgeMin)&&policy.maxSnapshotAgeMin>0&&
    Number.isSafeInteger(policy.maxPhysicalAgeMin)&&policy.maxPhysicalAgeMin>0,'Invalid freshness policy.');
  const now=Date.parse(policy.asOf),captured=Date.parse(s.capturedAt);
  check(now>=captured,'Evaluation precedes snapshot capture.');
  const findings:InventoryFinding[]=[];
  if(s.nodes.length<2||s.links.length===0)findings.push({code:'EMPTY_TOPOLOGY'});
  if(!s.sourceComplete)findings.push({code:'SOURCE_INCOMPLETE'});
  if(!s.coverageAttested)findings.push({code:'COVERAGE_UNATTESTED'});
  if(now-captured>policy.maxSnapshotAgeMin*60000)findings.push({code:'SNAPSHOT_STALE'});
  for(const l of s.links){
    if(!l.resourceIds?.length||l.lastChangedAt===null||l.physicalVerifiedAt===null)
      findings.push({code:'PHYSICAL_MISSING',linkId:l.id});
    else if(Date.parse(l.physicalVerifiedAt)<Date.parse(l.lastChangedAt)||
      now-Date.parse(l.physicalVerifiedAt)>policy.maxPhysicalAgeMin*60000)
      findings.push({code:'PHYSICAL_STALE',linkId:l.id});
  }
  return {snapshotId:s.snapshotId,coverageComplete:findings.length===0,findings};
}
export interface InventoryDelta { added:string[]; removed:string[]; changed:string[] }
export interface InventoryDrift {
  previousSnapshotId:string; currentSnapshotId:string;
  nodes:InventoryDelta; links:InventoryDelta;
  topologyChanged:boolean; requiresReanalysis:boolean;
}
function delta<T extends {id:string}>(a:T[],b:T[],key:(x:T)=>string):InventoryDelta{
  const old=new Map(a.map(x=>[x.id,key(x)])),next=new Map(b.map(x=>[x.id,key(x)]));
  return {added:b.filter(x=>!old.has(x.id)).map(x=>x.id),
    removed:a.filter(x=>!next.has(x.id)).map(x=>x.id),
    changed:b.filter(x=>old.has(x.id)&&old.get(x.id)!==next.get(x.id)).map(x=>x.id)};
}
export function compareInventorySnapshots(previous:InventorySnapshot,current:InventorySnapshot):InventoryDrift{
  const a=normalizeInventory(previous),b=normalizeInventory(current);
  check(a.scopeId===b.scopeId,'Inventory scopes differ.');
  check(Date.parse(a.capturedAt)<=Date.parse(b.capturedAt),'Snapshot order is reversed.');
  check(a.snapshotId!==b.snapshotId||JSON.stringify(a)===JSON.stringify(b),'Immutable snapshot ID reused for different contents.');
  const nodes=delta(a.nodes,b.nodes,n=>JSON.stringify(n.resourceIds));
  const links=delta(a.links,b.links,l=>JSON.stringify([l.from,l.to,l.direction,l.resourceIds]));
  const topologyChanged=[nodes,links].some(d=>d.added.length+d.removed.length+d.changed.length>0);
  return {previousSnapshotId:a.snapshotId,currentSnapshotId:b.snapshotId,nodes,links,topologyChanged,
    requiresReanalysis:a.snapshotId!==b.snapshotId||topologyChanged};
}
export interface InventoryMaintenancePlan extends Omit<GraphMaintenanceInput,'nodes'|'links'|'hypothesisCoverageComplete'> {
  inventorySnapshotId:string;
  hypothesisCoverageComplete:boolean;
}
export interface InventoryGraphPreparation { graph:GraphMaintenanceInput; assessment:InventoryAssessment }
/** Bind a plan/hypothesis version to an exact inventory version; the graph
 * caller still validates its full input. Never promote stale/unknown data. */
export function prepareInventoryAnalysis(snapshot:InventorySnapshot,plan:InventoryMaintenancePlan,
  policy:InventoryPolicy):InventoryGraphPreparation{
  const s=normalizeInventory(snapshot);
  check(obj(plan)&&id(plan.inventorySnapshotId)&&plan.serviceId===s.scopeId,'Plan inventory scope mismatch.');
  if(plan.inventorySnapshotId!==s.snapshotId)throw new InventoryError('STALE_INPUT','Plan references a different inventory snapshot.');
  const assessment=assessInventory(s,policy);
  check(Array.isArray(plan.jobs)&&Array.isArray(plan.hypotheses)&&typeof plan.hypothesisCoverageComplete==='boolean','Invalid plan.');
  limit(plan.jobs.length<=24&&plan.hypotheses.length<=32,'Plan exceeds engine bounds.');
  const known=new Set<string>();
  for(const n of s.nodes){known.add('node:'+n.id);for(const r of n.resourceIds??[])known.add(r);}
  for(const l of s.links){known.add('link:'+l.id);for(const r of l.resourceIds??[])known.add(r);}
  for(const h of plan.hypotheses){
    check(obj(h)&&obj(h.yes)&&obj(h.no),'Invalid hypothesis.');
    for(const a of [h.yes,h.no]){
      for(const group of [a.linkResourceOverrides,a.nodeResourceOverrides]){
        if(group===undefined)continue;
        check(obj(group),'Invalid resource overrides.');
        for(const rs of Object.values(group))for(const r of resources(rs))known.add(r);
      }
    }
  }
  for(const j of plan.jobs){
    check(obj(j)&&id(j.id)&&Array.isArray(j.affectedResourceIds),'Invalid maintenance job.');
    for(const r of resources(j.affectedResourceIds)){
      if(!known.has(r))assessment.findings.push({code:'UNMAPPED_JOB_RESOURCE',jobId:j.id,resourceId:r});
    }
  }
  assessment.coverageComplete=assessment.findings.length===0;
  const {inventorySnapshotId:_id,...base}=plan;
  return {assessment,graph:{...base,nodes:s.nodes,links:s.links.map(({lastChangedAt:_c,physicalVerifiedAt:_v,...l})=>l),
    hypothesisCoverageComplete:plan.hypothesisCoverageComplete&&assessment.coverageComplete}};
}
