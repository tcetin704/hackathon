/** EvidenceCost V7: exact minor-unit component arithmetic, qualification and lead-time
 * screening, then conditional connectivity decision analysis. No live cost discovery. */
import type { AnalyzeInput, AnalyzeResult } from '../shared/types';
import type { VerificationDecisionReport } from './decision';

type Analyze = (input:AnalyzeInput)=>AnalyzeResult;
type Evaluate = (input:AnalyzeInput,analyze:Analyze)=>VerificationDecisionReport;
export const COST_LIMITS=Object.freeze({methods:128, maxAmountMinor:1_000_000_000,
  maxMinutes:1_000_000});
export type CostAmount=number|null;
export interface VerificationMethod {
  methodId:string; evidenceId:string; name:string;
  /** Trusted operator confirms method can answer this exact binary question in time. */
  qualification:'ATTESTED'|'UNVERIFIED';
  elapsedMin:number|null;
  /** Aggregate billable person-minutes across all staff (may exceed elapsedMin). */
  staffMinutes:number|null;
  hourlyLaborRateMinor:CostAmount;
  travelCostMinor:CostAmount;
  equipmentCostMinor:CostAmount;
  externalServiceCostMinor:CostAmount;
  /** Explicit assumed verification-related service impact only, not delay time. */
  serviceImpactMin:number|null;
  serviceImpactRatePerMinMinor:CostAmount;
}
export interface EvidenceWindow {
  evidenceId:string; availableBeforeDecisionMin:number|null;
}
export interface JobDelayRate {
  jobId:string;
  coordinationPerMinMinor:CostAmount;
  standbyPerMinMinor:CostAmount;
  contractualDelayPerMinMinor:CostAmount;
}
export interface CostProfile {
  serviceId:string; planVersion:string; currency:string;
  /** 1, 10, 100 or 1000 according to the configured currency. USD = 100. */
  minorUnitsPerMajor:1|10|100|1000;
  methods:VerificationMethod[];
  windows:EvidenceWindow[];
  jobDelayRates:JobDelayRate[];
}
export interface MethodCost {
  methodId:string;evidenceId:string;name:string;
  elapsedMin:number|null;
  laborMinor:CostAmount;
  travelMinor:CostAmount; equipmentMinor:CostAmount; externalMinor:CostAmount; impactMinor:CostAmount;
  totalMinor:CostAmount;
  eligibility:'ELIGIBLE'|'UNVERIFIED_METHOD'|'UNKNOWN_TIMING'|'TOO_LATE'|'UNKNOWN_COST';
}
export interface MethodDecision {
  methodId:string; outcomes:{answer:'yes'|'no';totalCostMajor:number|null}[];
}
export interface EvidenceCostReport {
  reportVersion:'1';serviceId:string;planVersion:string;currency:string;minorUnitsPerMajor:number;
  methods:MethodCost[];
  chosenMethods:{evidenceId:string;methodId:string}[];
  jobDelayRates:{jobId:string;rateMinorPerMin:CostAmount}[];
  decision:VerificationDecisionReport;
  selectedQuestionMethodId:string|null;
  eligibleAlternativesForQuestion:MethodDecision[];
  warnings:string[];
}
export class EvidenceCostError extends Error {
  readonly code:'INVALID_INPUT'|'LIMIT_EXCEEDED'|'STALE_INPUT';
  constructor(code:EvidenceCostError['code'],message:string){super(message);this.name='EvidenceCostError';this.code=code;}
}
function check(ok:unknown,message:string):asserts ok{
  if(!ok)throw new EvidenceCostError('INVALID_INPUT',message);
}
function limit(ok:unknown,message:string):asserts ok{
  if(!ok)throw new EvidenceCostError('LIMIT_EXCEEDED',message);
}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const text=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=4096;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const bounded=(x:unknown,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=max;
function amount(x:unknown):CostAmount{
  check(x===null||bounded(x,COST_LIMITS.maxAmountMinor),'Money must be nonnegative integer minor units or null.');
  return x;
}
function minutes(x:unknown):number|null{
  check(x===null||bounded(x,COST_LIMITS.maxMinutes),'Minutes must be a nonnegative integer or null.');
  return x;
}
function exact(n:bigint):number{
  limit(n<=BigInt(COST_LIMITS.maxAmountMinor),'Calculated cost exceeds supported bound.');
  return Number(n);
}
function multiply(a:CostAmount,b:CostAmount,divisor=1):CostAmount {
  if(a===0||b===0)return 0;
  if(a===null||b===null)return null;
  const d=BigInt(divisor);
  return exact((BigInt(a)*BigInt(b)+d-1n)/d);
}
function sum(xs:CostAmount[]):CostAmount{
  if(xs.some(x=>x===null))return null;
  return exact(xs.reduce<bigint>((a,b)=>a+BigInt(b!),0n));
}
/** Round aggregate labor component upward to the next minor unit. */
export function calculateVerificationCost(m:VerificationMethod,windowMin:number|null):MethodCost{
  check(object(m)&&text(m.methodId)&&text(m.evidenceId)&&text(m.name),'Invalid verification method.');
  check(m.qualification==='ATTESTED'||m.qualification==='UNVERIFIED','Invalid method qualification.');
  const elapsedMin=minutes(m.elapsedMin),window=minutes(windowMin);
  const staff=minutes(m.staffMinutes),rate=amount(m.hourlyLaborRateMinor);
  const laborMinor=multiply(staff,rate,60),travelMinor=amount(m.travelCostMinor),
    equipmentMinor=amount(m.equipmentCostMinor),externalMinor=amount(m.externalServiceCostMinor);
  const impactMinor=multiply(minutes(m.serviceImpactMin),amount(m.serviceImpactRatePerMinMinor));
  const totalMinor=sum([laborMinor,travelMinor,equipmentMinor,externalMinor,impactMinor]);
  const eligibility:MethodCost['eligibility']=m.qualification!=='ATTESTED'?'UNVERIFIED_METHOD':
    elapsedMin===null||window===null?'UNKNOWN_TIMING':
    elapsedMin>window?'TOO_LATE':totalMinor===null?'UNKNOWN_COST':'ELIGIBLE';
  return {methodId:m.methodId,evidenceId:m.evidenceId,name:m.name,elapsedMin,
    laborMinor,travelMinor,equipmentMinor,externalMinor,impactMinor,totalMinor,eligibility};
}
export function evaluateEvidenceCosts(input:AnalyzeInput,profile:CostProfile,authoritativePlanVersion:string,
  analyze:Analyze,evaluate:Evaluate,validate:(input:unknown)=>void):EvidenceCostReport{
  validate(input);
  check(object(profile)&&text(authoritativePlanVersion)&&text(profile.planVersion)&&
    profile.serviceId===input.serviceId&&profile.currency===input.currency,'Cost profile scope or currency mismatch.');
  if(profile.planVersion!==authoritativePlanVersion)throw new EvidenceCostError('STALE_INPUT','Cost inputs refer to another plan version.');
  check([1,10,100,1000].includes(profile.minorUnitsPerMajor),'Invalid minor unit scale.');
  check(Array.isArray(profile.methods)&&Array.isArray(profile.windows)&&Array.isArray(profile.jobDelayRates),'Missing profile arrays.');
  limit(profile.methods.length<=COST_LIMITS.methods&&profile.windows.length<=128&&profile.jobDelayRates.length<=24,'Cost profile record limit exceeded.');
  const ev=new Set(input.evidence.map(e=>e.id)), jobs=new Set(input.jobs.map(j=>j.id));
  const windows=new Map<string,number|null>(), rates=new Map<string,CostAmount>();
  for(const w of profile.windows){
    check(object(w)&&text(w.evidenceId)&&ev.has(w.evidenceId)&&!windows.has(w.evidenceId),'Unknown or duplicate evidence window.');
    windows.set(w.evidenceId,minutes(w.availableBeforeDecisionMin));
  }
  for(const r of profile.jobDelayRates){
    check(object(r)&&text(r.jobId)&&jobs.has(r.jobId)&&!rates.has(r.jobId),'Unknown or duplicate delay rate.');
    rates.set(r.jobId,sum([amount(r.coordinationPerMinMinor),amount(r.standbyPerMinMinor),amount(r.contractualDelayPerMinMinor)]));
  }
  const ids=new Set<string>();
  const methods:MethodCost[]=profile.methods.map(m=>{
    check(object(m)&&text(m.methodId)&&text(m.evidenceId)&&ev.has(m.evidenceId)&&!ids.has(m.methodId),'Unknown evidence or duplicate method.');
    ids.add(m.methodId);
    return calculateVerificationCost(m,windows.get(m.evidenceId)??null);
  }).sort((a,b)=>cmp(a.evidenceId,b.evidenceId)||cmp(a.methodId,b.methodId));
  const chosen=new Map<string,MethodCost>();
  // Cost only breaks ties between equally qualified methods for the same question.
  // Faster method wins an equal-cost tie, then stable method ID.
  for(const m of methods.filter(m=>m.eligibility==='ELIGIBLE')){
    const old=chosen.get(m.evidenceId);
    if(!old||m.totalMinor!<old.totalMinor!||(m.totalMinor===old.totalMinor&&
       (m.elapsedMin!<old.elapsedMin!||(m.elapsedMin===old.elapsedMin&&cmp(m.methodId,old.methodId)<0))))
      chosen.set(m.evidenceId,m);
  }
  const scale=profile.minorUnitsPerMajor;
  // V7 owns the full cost profile for this evaluation; never fall back to a
  // legacy estimate if a method or job rate is missing.
  const enriched:AnalyzeInput={
    ...input,
    evidence:input.evidence.map(({verificationCost:_legacy,...e})=>{
      const c=chosen.get(e.id)?.totalMinor;
      return c===undefined||c===null?e:{...e,verificationCost:c/scale};
    }),
    jobs:input.jobs.map(({delayCostPerMin:_legacy,...j})=>{
      const c=rates.get(j.id);
      return c===undefined||c===null?j:{...j,delayCostPerMin:c/scale};
    }),
  };
  const decision=evaluate(enriched,analyze);
  const selected=decision.question?.evidenceId;
  const selectedQuestionMethodId=selected?chosen.get(selected)?.methodId??null:null;
  const eligibleAlternativesForQuestion:MethodDecision[]=methods
    .filter(m=>m.evidenceId===selected&&m.eligibility==='ELIGIBLE')
    .map(m=>({methodId:m.methodId,outcomes:decision.outcomes.map(o=>({
      answer:o.answer,totalCostMajor:decision.coverageComplete&&o.plan.state!=='INSUFFICIENT_MODEL'&&
        o.plan.delayCost!==null?m.totalMinor!/scale+o.plan.delayCost:null
    }))}));
  const warnings=[
    'User/organization-supplied illustrative cost inputs; no market price or probability is estimated.',
    'Only attested methods completing within the available pre-decision window and with known costs are eligible.',
    'Verification consumes the stated time; the available window must already account for scheduling and operational lead time.',
    'Economic comparison uses V3 connectivity-only minimum-delay single-job plans; capacity feasibility and other production constraints require separate checks.',
    'The component-based profile replaces legacy verification and job-delay estimates for this evaluation; missing values remain unknown.',
  ];
  if(selected&&!selectedQuestionMethodId)warnings.push('No qualified method with known costs and sufficient time is specified for the selected question.');
  return {reportVersion:'1',serviceId:input.serviceId,planVersion:authoritativePlanVersion,currency:input.currency,
    minorUnitsPerMajor:scale,methods,chosenMethods:[...chosen.entries()].map(([e,m])=>({evidenceId:e,methodId:m.methodId})),
    jobDelayRates:[...jobs].sort(cmp).map(jobId=>({jobId,rateMinorPerMin:rates.get(jobId)??null})),
    decision,selectedQuestionMethodId,eligibleAlternativesForQuestion,warnings};
}
