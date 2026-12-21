/**
 * Bounded multi-change schedule optimizer. The existing analyzer is injected
 * and is the single source of modeled feasibility (no duplicate risk logic).
 */
import type { AnalyzeInput, AnalyzeResult, MaintenanceJob } from '../shared/types';

export const SCHEDULER_LIMITS = Object.freeze({ defaultCandidates: 3000, maxCandidates: 10000, maxMovedJobs: 2 });
export type ScheduleObjective = 'MIN_TOTAL_DELAY' | 'MIN_MOVED_JOBS';
export interface ScheduleOptions {
  maxMovedJobs?: 1 | 2;
  maxCandidates?: number;
  objective?: ScheduleObjective;
}
export interface JobMove {
  jobId: string;
  oldStartMin: number;
  newStartMin: number;
  delayMin: number;
  delayCost: number | null;
}
export interface MultiShiftPlan {
  moves: JobMove[];
  movedJobCount: number;
  totalDelayMin: number;
  maxIndividualDelayMin: number;
  totalDelayCost: number | null;
  verifiedScenarioIds: string[];
  /** True only for the supplied complete model, not a live network guarantee. */
  modelVerified: boolean;
}
export type SearchStatus =
  | 'NO_CHANGE_NEEDED'
  | 'FEASIBLE_PLAN'
  | 'NO_FEASIBLE_PLAN_WITHIN_BOUNDS'
  | 'SEARCH_LIMIT_REACHED'
  | 'INSUFFICIENT_MODEL'
  | 'BASELINE_INFEASIBLE';

export interface ScheduleOptimizationResult {
  reportVersion: '1';
  serviceId: string;
  currency: string;
  searchStatus: SearchStatus;
  objective: ScheduleObjective;
  maxMovedJobs: 1 | 2;
  candidateBudget: number;
  candidatesChecked: number;
  concurrencyRejectedCandidates: number;
  optimalWithinModeledSearchSpace: boolean;
  coverageComplete: boolean;
  plan: MultiShiftPlan | null;
  warnings: string[];
}
type Analyze = (input: AnalyzeInput) => AnalyzeResult;
type ScheduleInput = Pick<AnalyzeInput,'serviceId'|'currency'|'horizonMin'|'stepMin'|'jobs'|'coverageComplete'> & {scenarios: {id:string}[]};
type Feasibility<T extends ScheduleInput> = (input:T)=>boolean;
type ShiftCandidate = { job: MaintenanceJob; delayMin: number }[];
type JobWindow = { job: MaintenanceJob; cap: number };

export class ScheduleError extends Error {
  readonly code = 'INVALID_INPUT' as const;
  constructor(message: string) {
    super(message); this.name = 'ScheduleError';
  }
}
const cmp = (a: string,b: string): number => a < b ? -1 : a > b ? 1 : 0;
function optionsOf(options?: ScheduleOptions): Required<ScheduleOptions> {
  const result: Required<ScheduleOptions> = {maxMovedJobs: options?.maxMovedJobs ?? 2,
    maxCandidates: options?.maxCandidates ?? SCHEDULER_LIMITS.defaultCandidates,
    objective: options?.objective ?? 'MIN_TOTAL_DELAY'};
  if (result.maxMovedJobs !== 1 && result.maxMovedJobs !== 2) throw new ScheduleError('maxMovedJobs must be 1 or 2.');
  if (!Number.isSafeInteger(result.maxCandidates) || result.maxCandidates < 1 ||
      result.maxCandidates > SCHEDULER_LIMITS.maxCandidates) {
    throw new ScheduleError('maxCandidates must be an integer from 1 to ' + SCHEDULER_LIMITS.maxCandidates + '.');
  }
  if (result.objective !== 'MIN_TOTAL_DELAY' && result.objective !== 'MIN_MOVED_JOBS') {
    throw new ScheduleError('Unsupported scheduling objective.');
  }
  return result;
}
function delayWindows(input: ScheduleInput): JobWindow[] {
  return [...input.jobs].sort((a,b)=>cmp(a.id,b.id)).map(job=>({
    job,
    cap: Math.floor(Math.min(job.maxDelayMin,input.horizonMin-job.startMin-job.durationMin)/input.stepMin),
  })).filter(w=>w.cap>0);
}

/** Enumerate candidates sorted by the declared exact objective and deterministic tie-break. */
function* candidates(input: ScheduleInput, opts: Required<ScheduleOptions>): Generator<ShiftCandidate> {
  const windows = delayWindows(input);
  const highestCaps = windows.map(w=>w.cap).sort((a,b)=>b-a);
  const limit = highestCaps.slice(0,opts.maxMovedJobs).reduce((a,b)=>a+b,0);
  const step = input.stepMin;
  function* singles(total:number): Generator<ShiftCandidate> {
    for(const w of windows) if(total<=w.cap) yield [{job:w.job,delayMin:total*step}];
  }
  function* pairs(total:number): Generator<ShiftCandidate> {
    if(opts.maxMovedJobs!==2 || total<2) return;
    for(let i=0;i<windows.length;i++) {
      for(let j=i+1;j<windows.length;j++) {
        const a=windows[i],b=windows[j];
        const minFirst=Math.max(1,total-b.cap),maxFirst=Math.min(a.cap,total-1);
        for(let first=minFirst;first<=maxFirst;first++) {
          yield [{job:a.job,delayMin:first*step},{job:b.job,delayMin:(total-first)*step}];
        }
      }
    }
  }
  if(opts.objective==='MIN_MOVED_JOBS') {
    for(let total=1;total<=(highestCaps[0]??0);total++) yield* singles(total);
    if(opts.maxMovedJobs===2) for(let total=2;total<=limit;total++) yield* pairs(total);
  } else {
    // Minimum total delay, then fewer changed work items, then stable job IDs.
    for(let total=1;total<=limit;total++) {
      yield* singles(total);
      yield* pairs(total);
    }
  }
}

/** Evaluate exactly the proposed times, without nested shift searches. */
function shifted<T extends ScheduleInput>(input:T, candidate:ShiftCandidate):T {
  const moves=new Map(candidate.map(m=>[m.job.id,m.delayMin]));
  return {...input,jobs:input.jobs.map(j=>({...j,startMin:j.startMin+(moves.get(j.id)??0),maxDelayMin:0}))};
}
function allModeledRoutesRemainAvailable(result: AnalyzeResult,input: AnalyzeInput): boolean {
  // Engine-produced result must cover all current scenarios, none with outage.
  const ids = new Set(result.scenarioResults.map(s=>s.scenarioId));
  return input.scenarios.length>0 && ids.size===input.scenarios.length &&
    input.scenarios.every(s=>ids.has(s.id)) && result.scenarioResults.every(s=>s.outageMin===0);
}
function isConcurrentLimit(err:unknown):boolean {
  if(typeof err!=='object'||err===null) return false;
  const e=err as {code?:unknown;message?:unknown};
  return e.code==='LIMIT_EXCEEDED' && typeof e.message==='string' && /concurrent jobs/i.test(e.message);
}
function makePlan(input: ScheduleInput, moves: ShiftCandidate): MultiShiftPlan {
  const mapped: JobMove[]=moves.map(m=>({
    jobId:m.job.id, oldStartMin:m.job.startMin, newStartMin:m.job.startMin+m.delayMin,
    delayMin:m.delayMin,delayCost:m.job.delayCostPerMin===undefined?null:m.job.delayCostPerMin*m.delayMin,
  }));
  const sum=mapped.every(m=>m.delayCost!==null)?mapped.reduce((a,m)=>a+m.delayCost!,0):null;
  return {
    moves:mapped,movedJobCount:mapped.length,totalDelayMin:mapped.reduce((a,m)=>a+m.delayMin,0),
    maxIndividualDelayMin:Math.max(0,...mapped.map(m=>m.delayMin)),
    totalDelayCost:sum!==null&&Number.isFinite(sum)?sum:null,
    verifiedScenarioIds:input.scenarios.map(s=>s.id),modelVerified:input.coverageComplete,
  };
}

/**
 * Find the first feasible candidate in the objective-ordered search space.
 * On budget exhaustion, never claim that a plan is impossible or optimal.
 * Candidate limits and maxMovedJobs are explicit in the report.
 */
export function optimizeMaintenanceSchedule(input:AnalyzeInput, analyze:Analyze,
  options?:ScheduleOptions):ScheduleOptimizationResult {
  return optimizeScheduleWithFeasibility(input,proposal=>allModeledRoutesRemainAvailable(
    analyze(proposal===input?input:{...proposal,evidence:proposal.evidence.map(e=>({...e,question:undefined}))}),proposal),options);
}

/** Shared bounded search. The caller must validate and evaluate each exact schedule.
 * A true predicate must establish feasibility in every declared scenario. */
export function optimizeScheduleWithFeasibility<T extends ScheduleInput>(input:T,feasible:Feasibility<T>,
  options?:ScheduleOptions, blocked?:'BASELINE_INFEASIBLE'|'INSUFFICIENT_MODEL'):ScheduleOptimizationResult {
  const opts=optionsOf(options);
  const initial=blocked?false:feasible(input);
  const warnings=[
    'Model-only optimization: no live network safety guarantee or automatic maintenance approval.',
    'Search is limited to positive delays on the existing time grid and at most the specified number of jobs.',
    'The selected objective is delay/intervention based; monetary cost is reported, not minimized.',
  ];
  const report:ScheduleOptimizationResult={
    reportVersion:'1',serviceId:input.serviceId,currency:input.currency,searchStatus:'NO_FEASIBLE_PLAN_WITHIN_BOUNDS',
    objective:opts.objective,maxMovedJobs:opts.maxMovedJobs,candidateBudget:opts.maxCandidates,
    candidatesChecked:0,concurrencyRejectedCandidates:0,optimalWithinModeledSearchSpace:false,
    coverageComplete:input.coverageComplete,plan:null,warnings,
  };
  if(blocked){report.searchStatus=blocked;warnings.push('Baseline capacity or evidence must be resolved before scheduling.');return report;}
  if(!input.coverageComplete) warnings.push('Topology coverage is incomplete; any found plan is conditional on the modeled scenarios.');
  if(input.scenarios.length===0) {
    report.searchStatus='INSUFFICIENT_MODEL';
    return report;
  }
  if(initial) {
    report.plan=makePlan(input,[]);
    report.searchStatus=input.coverageComplete?'NO_CHANGE_NEEDED':'INSUFFICIENT_MODEL';
    report.optimalWithinModeledSearchSpace=true;
    return report;
  }
  for(const candidate of candidates(input,opts)) {
    if(report.candidatesChecked>=opts.maxCandidates) {
      report.searchStatus='SEARCH_LIMIT_REACHED';
      warnings.push('Candidate budget exhausted. No claim is made that no feasible schedule exists.');
      return report;
    }
    report.candidatesChecked++;
    let tested:boolean;
    try { tested=feasible(shifted(input,candidate)); }
    catch(e) {
      // The original input was valid; shifting can violate its concurrency cap.
      if(isConcurrentLimit(e)) {report.concurrencyRejectedCandidates++;continue;}
      throw e;
    }
    if(!tested) continue;
    report.plan=makePlan(input,candidate);
    report.searchStatus=input.coverageComplete?'FEASIBLE_PLAN':'INSUFFICIENT_MODEL';
    report.optimalWithinModeledSearchSpace=true;
    return report;
  }
  if(!input.coverageComplete) {
    report.searchStatus='INSUFFICIENT_MODEL';
    warnings.push('No feasible schedule was found in the bounded modeled search. Unmodeled topology remains unknown.');
  }
  return report;
}
