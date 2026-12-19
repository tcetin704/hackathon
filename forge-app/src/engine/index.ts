/**
 * CutWitness + RouteGuard — deterministic, bounded decision-support engine.
 * No Forge, network access, external services, or runtime dependencies.
 * All times are integer minutes relative to the UTC-offset horizonStart.
 */
import type {
  AnalyzeInput, AnalyzeResult, Evidence, MaintenanceJob, TopologyScenario,
  ScenarioResult, OutageInterval, ShiftProposal, VerificationQuestion, RiskStatus,
} from '../shared/types';

export const ENGINE_VERSION = '1.0.0';
export const LIMITS = Object.freeze({
  horizonMin: 1440,
  jobs: 24,
  concurrentJobs: 8,
  scenarios: 8,
  pathsPerScenario: 64,
  resourcesPerPathOrJob: 128,
  evidence: 128,
  textLength: 4096,
});

type EngineErrorCode = 'INVALID_INPUT' | 'LIMIT_EXCEEDED';
export class AnalysisError extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'AnalysisError';
    this.code = code;
  }
}

const fail = (message: string): never => { throw new AnalysisError('INVALID_INPUT', message); };
const over = (message: string): never => { throw new AnalysisError('LIMIT_EXCEEDED', message); };
const compareId = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmptyString = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= LIMITS.textLength;
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const money = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const stringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && Array.from(v).every(nonEmptyString);

function requireObject(v: unknown, label: string): Record<string, unknown> {
  if (!isObject(v)) return fail(label + ' must be an object.');
  return v;
}

function requireText(v: unknown, label: string): string {
  if (!nonEmptyString(v)) return fail(label + ' must be a non-empty string.');
  return v;
}

function requireInt(v: unknown, label: string, min: number): number {
  if (!integer(v) || v < min) return fail(label + ' must be an integer >= ' + min + '.');
  return v;
}

function requireArray(v: unknown, label: string, max: number): unknown[] {
  if (!Array.isArray(v)) return fail(label + ' must be an array.');
  if (v.length > max) over(label + ' exceeds limit ' + max + '.');
  return v;
}

function requireStrings(v: unknown, label: string, max: number, min = 0): string[] {
  if (!stringArray(v)) return fail(label + ' must contain non-empty strings.');
  if (v.length > max) over(label + ' exceeds limit ' + max + '.');
  if (v.length < min) fail(label + ' must contain at least ' + min + ' item(s).');
  if (new Set(v).size !== v.length) fail(label + ' must not contain duplicate IDs.');
  return v;
}

/** ISO 8601 timestamp, with explicit zone; day/month are checked before parsing. */
function timestamp(v: unknown, label: string, nullable = false): number | null {
  if (nullable && v === null) return null;
  if (typeof v !== 'string') return fail(label + ' must be an ISO 8601 timestamp.');
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(v);
  if (!parts) return fail(label + ' must include an explicit UTC offset or Z.');
  const [, year, month, day, hour, minute, second, zone] = parts;
  const y = Number(year), m = Number(month), d = Number(day);
  const lastDay = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  if (!lastDay || d < 1 || d > lastDay || Number(hour) > 23 ||
      Number(minute) > 59 || Number(second ?? 0) > 59) {
    return fail(label + ' is not a valid calendar time.');
  }
  if (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4)) > 59)) {
    return fail(label + ' has an invalid UTC offset.');
  }
  const ms = Date.parse(v);
  if (!Number.isFinite(ms)) return fail(label + ' is invalid.');
  return ms;
}

type TimedJob = { job: MaintenanceJob; start: number; end: number };
type TimeSlice = { start: number; end: number; active: TimedJob[] };
type EventBucket = { start: TimedJob[]; end: TimedJob[] };
type CompiledScenario = {
  scenario: TopologyScenario;
  fullMask: bigint;
  pathIds: string[];
  jobMasks: Map<string, bigint>;
};

function orderedJobs(jobs: readonly MaintenanceJob[]): MaintenanceJob[] {
  return [...jobs].sort((a, b) => compareId(a.id, b.id));
}

function assertUnique(ids: Set<string>, id: string, label: string): void {
  if (ids.has(id)) fail('Duplicate ' + label + ': ' + id);
  ids.add(id);
}

/** Public validator: never trust input from a Jira resolver, UI, or a fixture. */
export function validateInput(value: unknown): asserts value is AnalyzeInput {
  const x = requireObject(value, 'input');
  if (x.contractVersion !== '1') fail('Unsupported contractVersion; expected 1.');
  requireText(x.serviceId, 'serviceId');
  timestamp(x.horizonStart, 'horizonStart');
  const horizon = requireInt(x.horizonMin, 'horizonMin', 1);
  if (horizon > LIMITS.horizonMin) over('horizonMin exceeds ' + LIMITS.horizonMin + '.');
  const step = requireInt(x.stepMin, 'stepMin', 1);
  if (step > horizon) fail('stepMin must not exceed horizonMin.');
  requireText(x.currency, 'currency');
  if (typeof x.coverageComplete !== 'boolean') fail('coverageComplete must be boolean.');

  const evidence = requireArray(x.evidence, 'evidence', LIMITS.evidence);
  const evidenceIds = new Set<string>();
  for (const raw of evidence) {
    const e = requireObject(raw, 'evidence entry');
    const id = requireText(e.id, 'evidence.id');
    assertUnique(evidenceIds, id, 'evidence ID');
    requireText(e.title, 'evidence.title');
    requireText(e.sourceRef, 'evidence.sourceRef');
    timestamp(e.observedAt, 'evidence.observedAt', true);
    timestamp(e.lastTopologyChangeAt, 'evidence.lastTopologyChangeAt', true);
    if (typeof e.status !== 'string' || !['VERIFIED', 'STALE', 'MISSING', 'CONFLICTING'].includes(e.status)) {
      fail('Invalid evidence.status for ' + id + '.');
    }
    if (e.question !== undefined) requireText(e.question, 'evidence.question');
    if (e.verificationCost !== undefined && !money(e.verificationCost)) {
      fail('evidence.verificationCost must be a finite nonnegative number.');
    }
    if (e.answerScenarioIds !== undefined) {
      const a = requireObject(e.answerScenarioIds, 'evidence.answerScenarioIds');
      const yes = requireStrings(a.yes, 'evidence.answerScenarioIds.yes', LIMITS.scenarios);
      const no = requireStrings(a.no, 'evidence.answerScenarioIds.no', LIMITS.scenarios);
      if (yes.some(id => no.includes(id))) fail('Evidence answer groups must be disjoint.');
    }
  }

  const scenarios = requireArray(x.scenarios, 'scenarios', LIMITS.scenarios);
  if (x.coverageComplete && scenarios.length === 0) fail('A complete model needs a scenario.');
  const scenarioIds = new Set<string>();
  for (const raw of scenarios) {
    const scenario = requireObject(raw, 'scenario');
    const id = requireText(scenario.id, 'scenario.id');
    assertUnique(scenarioIds, id, 'scenario ID');
    requireText(scenario.name, 'scenario.name');
    const refs = requireStrings(scenario.evidenceIds, 'scenario.evidenceIds', LIMITS.evidence);
    for (const ref of refs) if (!evidenceIds.has(ref)) fail('Unknown evidence reference: ' + ref);
    const paths = requireArray(scenario.paths, 'scenario.paths', LIMITS.pathsPerScenario);
    if (paths.length === 0) fail('Each modeled scenario must have at least one known path.');
    const pathIds = new Set<string>();
    for (const rawPath of paths) {
      const path = requireObject(rawPath, 'path');
      const pathId = requireText(path.id, 'path.id');
      assertUnique(pathIds, pathId, 'path ID in ' + id);
      requireText(path.name, 'path.name');
      requireStrings(path.resourceIds, 'path.resourceIds', LIMITS.resourcesPerPathOrJob, 1);
    }
  }

  const jobs = requireArray(x.jobs, 'jobs', LIMITS.jobs);
  const jobIds = new Set<string>();
  for (const raw of jobs) {
    const j = requireObject(raw, 'job');
    const id = requireText(j.id, 'job.id');
    assertUnique(jobIds, id, 'job ID');
    requireText(j.issueKey, 'job.issueKey');
    requireText(j.sourceVersion, 'job.sourceVersion');
    const start = requireInt(j.startMin, 'job.startMin', 0);
    const duration = requireInt(j.durationMin, 'job.durationMin', 1);
    requireInt(j.maxDelayMin, 'job.maxDelayMin', 0);
    if (start >= horizon || duration > horizon - start) {
      fail('Job ' + id + ' lies outside the analysis horizon.');
    }
    requireStrings(j.affectedResourceIds, 'job.affectedResourceIds', LIMITS.resourcesPerPathOrJob, 1);
    if (j.delayCostPerMin !== undefined && (!money(j.delayCostPerMin) ||
        !Number.isFinite(j.delayCostPerMin * horizon))) {
      fail('job.delayCostPerMin must be nonnegative and bounded.');
    }
  }

  // Input has been structurally validated. Check the exact simultaneous-job cap.
  const typed = value as AnalyzeInput;
  const slices = makeSlices(typed.jobs, typed.horizonMin);
  if (slices.some(s => s.active.length > LIMITS.concurrentJobs)) {
    over('More than ' + LIMITS.concurrentJobs + ' concurrent jobs.');
  }
}

/** Sweep-line slicing. End events are handled before starts at the same minute. */
function makeSlices(jobs: readonly MaintenanceJob[], horizon: number,
  shiftedId?: string, delay = 0): TimeSlice[] {
  const events = new Map<number, EventBucket>();
  function bucket(t: number): EventBucket {
    let value = events.get(t);
    if (!value) { value = {start: [], end: []}; events.set(t, value); }
    return value;
  }
  bucket(0); bucket(horizon);
  for (const job of jobs) {
    const start = job.startMin + (job.id === shiftedId ? delay : 0);
    const active: TimedJob = {job, start, end: start + job.durationMin};
    bucket(active.start).start.push(active);
    bucket(active.end).end.push(active);
  }
  const times = [...events.keys()].sort((a, b) => a - b);
  const active = new Map<string, TimedJob>();
  const slices: TimeSlice[] = [];
  for (let i = 0; i < times.length - 1; i++) {
    const t = times[i], next = times[i + 1];
    const e = events.get(t)!;
    for (const j of e.end) active.delete(j.job.id);
    for (const j of e.start) active.set(j.job.id, j);
    if (next > t) slices.push({
      start: t, end: next,
      active: [...active.values()].sort((a, b) => compareId(a.job.id, b.job.id)),
    });
  }
  return slices;
}

/**
 * Compile the physical resource dependencies into path masks. A resource used
 * by two logical paths closes both paths when a matching job is active (SRLG).
 * BigInt avoids the 32-bit bitmask limitation and never appears in JSON output.
 */
function compileScenario(scenario: TopologyScenario, jobs: MaintenanceJob[]): CompiledScenario {
  const paths = [...scenario.paths].sort((a, b) => compareId(a.id, b.id));
  const resourceMasks = new Map<string, bigint>();
  for (let i = 0; i < paths.length; i++) {
    const bit = 1n << BigInt(i);
    for (const resource of paths[i].resourceIds) {
      resourceMasks.set(resource, (resourceMasks.get(resource) ?? 0n) | bit);
    }
  }
  const jobMasks = new Map<string, bigint>();
  for (const job of jobs) {
    let mask = 0n;
    for (const resource of job.affectedResourceIds) mask |= resourceMasks.get(resource) ?? 0n;
    jobMasks.set(job.id, mask);
  }
  return {scenario, pathIds: paths.map(p => p.id), jobMasks, fullMask: (1n << BigInt(paths.length)) - 1n};
}

function failedMask(scenario: CompiledScenario, active: readonly TimedJob[]): bigint {
  let mask = 0n;
  for (const {job} of active) mask |= scenario.jobMasks.get(job.id) ?? 0n;
  return mask;
}

/** Exact minimum cardinality, lexicographic tie-break among equal-size sets. */
function minimumWitness(s: CompiledScenario, active: readonly TimedJob[]): string[] {
  const ids = active.map(x => x.job.id).filter(id => (s.jobMasks.get(id) ?? 0n) !== 0n);
  if (ids.length > LIMITS.concurrentJobs) over('Concurrent witness search limit exceeded.');
  for (let size = 1; size <= ids.length; size++) {
    function search(start: number, chosen: string[], mask: bigint): string[] | null {
      if (chosen.length === size) return mask === s.fullMask ? chosen : null;
      const remaining = size - chosen.length;
      for (let i = start; i <= ids.length - remaining; i++) {
        const id = ids[i];
        const found = search(i + 1, [...chosen, id], mask | (s.jobMasks.get(id) ?? 0n));
        if (found) return found;
      }
      return null;
    }
    const found = search(0, [], 0n);
    if (found) return found;
  }
  return [];
}

function simulate(s: CompiledScenario, slices: TimeSlice[]): ScenarioResult {
  const outages: OutageInterval[] = [];
  for (const slice of slices) {
    const mask = failedMask(s, slice.active);
    if (mask !== s.fullMask) continue;
    const witness = minimumWitness(s, slice.active);
    if (witness.length === 0) throw new Error('Internal witness invariant failed.');
    const failed = s.pathIds.filter((_id, i) => (mask & (1n << BigInt(i))) !== 0n);
    outages.push({
      startMin: slice.start, endMin: slice.end,
      activeJobIds: slice.active.map(x => x.job.id),
      failedPathIds: failed,
      survivingPathIds: s.pathIds.filter(id => !failed.includes(id)),
      witnessJobIds: witness,
    });
  }
  return {scenarioId: s.scenario.id, outageMin: outages.reduce((total, o) => total + o.endMin - o.startMin, 0), outages};
}

function classify(results: ScenarioResult[], complete: boolean): RiskStatus {
  const affected = results.filter(r => r.outageMin > 0).length;
  if (affected === 0) return complete && results.length > 0 ? 'SAFE_IN_MODEL' : 'INSUFFICIENT_EVIDENCE';
  if (complete && affected === results.length) return 'CONFIRMED_OUTAGE';
  return 'POTENTIAL_OUTAGE';
}

type PlanContext = {
  input: AnalyzeInput;
  jobs: MaintenanceJob[];
  scenarios: CompiledScenario[];
  results: ScenarioResult[];
  shiftCache: Map<string, ShiftProposal | null>;
};

function scenarioCacheKey(scenarios: CompiledScenario[]): string {
  return JSON.stringify(scenarios.map(s => s.scenario.id).sort(compareId));
}

/**
 * Compare each candidate schedule once and reuse its safe-scenario bitset for
 * the full-model recommendation and every relevant evidence answer branch.
 * This avoids repeating the potentially expensive schedule search per question.
 */
function buildShiftCache(ctx: PlanContext): void {
  const {jobs, input, scenarios} = ctx;
  const groups = new Map<string, {scenarios: CompiledScenario[]; mask: number}>();
  const addGroup = (group: CompiledScenario[]) => {
    const key = scenarioCacheKey(group);
    if (groups.has(key) || ctx.shiftCache.has(key)) return;
    const ids = new Set(group.map(s => s.scenario.id));
    ctx.shiftCache.set(key, null);
    if (!group.length || !ctx.results.some(r => ids.has(r.scenarioId) && r.outageMin > 0)) return;
    let mask = 0;
    scenarios.forEach((s, i) => { if (ids.has(s.scenario.id)) mask |= 1 << i; });
    groups.set(key, {scenarios: group, mask});
  };
  addGroup(scenarios);
  for (const e of input.evidence) {
    if (!isUnresolved(e) || !e.question || !e.answerScenarioIds) continue;
    const yes = scenarios.filter(s => e.answerScenarioIds!.yes.includes(s.scenario.id));
    const no = scenarios.filter(s => e.answerScenarioIds!.no.includes(s.scenario.id));
    if (yes.length && no.length && yes.length + no.length === scenarios.length) {
      addGroup(yes); addGroup(no);
    }
  }
  const maxDelay = Math.max(0, ...jobs.map(j => Math.min(j.maxDelayMin, input.horizonMin - j.startMin - j.durationMin)));
  for (let delay = input.stepMin; delay <= maxDelay && groups.size > 0; delay += input.stepMin) {
    for (const job of jobs) {
      if (!groups.size) return;
      if (delay > job.maxDelayMin || delay > input.horizonMin - job.startMin - job.durationMin) continue;
      const slices = makeSlices(jobs, input.horizonMin, job.id, delay);
      if (slices.some(t => t.active.length > LIMITS.concurrentJobs)) continue;
      let safe = 0;
      scenarios.forEach((s, i) => {
        if (!slices.some(t => failedMask(s, t.active) === s.fullMask)) safe |= 1 << i;
      });
      // Candidates arrive in ascending delay / job ID order. First match wins.
      for (const [key, group] of groups) {
        if ((safe & group.mask) !== group.mask) continue;
        ctx.shiftCache.set(key, {
          jobId: job.id,
          oldStartMin: job.startMin,
          newStartMin: job.startMin + delay,
          delayMin: delay,
          delayCost: job.delayCostPerMin === undefined ? null : job.delayCostPerMin * delay,
          verifiedScenarioIds: group.scenarios.map(s => s.scenario.id),
          modelVerified: input.coverageComplete,
        });
        groups.delete(key);
      }
    }
  }
}

function searchShift(ctx: PlanContext, scenarios: CompiledScenario[]): ShiftProposal | null {
  return ctx.shiftCache.get(scenarioCacheKey(scenarios)) ?? null;
}

function isUnresolved(e: Evidence): boolean {
  if (e.status !== 'VERIFIED' || e.observedAt === null) return true;
  return e.lastTopologyChangeAt !== null &&
    Date.parse(e.observedAt) < Date.parse(e.lastTopologyChangeAt);
}

type Decision = { risk: RiskStatus; shift: ShiftProposal | null; hasOutage: boolean };
function branchDecision(ctx: PlanContext, scenarios: CompiledScenario[]): Decision {
  const ids = new Set(scenarios.map(s => s.scenario.id));
  const results = ctx.results.filter(r => ids.has(r.scenarioId));
  return {
    risk: classify(results, ctx.input.coverageComplete),
    shift: searchShift(ctx, scenarios),
    hasOutage: results.some(r => r.outageMin > 0),
  };
}
function shiftSignature(d: Decision): string {
  if (!d.hasOutage) return 'NO_OUTAGE';
  return d.shift === null ? 'NO_FEASIBLE_SHIFT' : d.shift.jobId + ':' + d.shift.delayMin;
}

/** Only ask questions that partition the currently modeled scenarios and change a decision. */
function chooseQuestion(ctx: PlanContext, robustShift: ShiftProposal | null): VerificationQuestion | null {
  let best: {question: VerificationQuestion; impact: number; cost: number} | null = null;
  for (const e of [...ctx.input.evidence].sort((a, b) => compareId(a.id, b.id))) {
    if (!isUnresolved(e) || !e.question || !e.answerScenarioIds) continue;
    const yes = ctx.scenarios.filter(s => e.answerScenarioIds!.yes.includes(s.scenario.id));
    const no = ctx.scenarios.filter(s => e.answerScenarioIds!.no.includes(s.scenario.id));
    // A question with incomplete coverage cannot cleanly resolve this finite set.
    if (!yes.length || !no.length || yes.length + no.length !== ctx.scenarios.length) continue;
    const a = branchDecision(ctx, yes), b = branchDecision(ctx, no);
    const impact = a.hasOutage !== b.hasOutage ? 3 :
      a.risk !== b.risk ? 2 : shiftSignature(a) !== shiftSignature(b) ? 1 : 0;
    if (!impact) continue;
    const cost = e.verificationCost ?? Number.POSITIVE_INFINITY;
    const question: VerificationQuestion = {
      evidenceId: e.id, question: e.question,
      affectedScenarioIds: ctx.scenarios.map(s => s.scenario.id),
      verificationCost: e.verificationCost ?? null,
      alternativeDelayCost: robustShift?.delayCost ?? null,
    };
    if (!best || impact > best.impact || (impact === best.impact &&
      (cost < best.cost || (cost === best.cost && compareId(e.id, best.question.evidenceId) < 0)))) {
      best = {question, impact, cost};
    }
  }
  return best?.question ?? null;
}

/**
 * Main shared contract. Pure (does not mutate input), deterministic, and bounded.
 * It reports modeled connectivity, not capacity, routing convergence or approval.
 */
export function analyzeMaintenance(input: AnalyzeInput): AnalyzeResult {
  validateInput(input);
  const jobs = orderedJobs(input.jobs);
  const scenarios = input.scenarios.map(s => compileScenario(s, jobs));
  const slices = makeSlices(jobs, input.horizonMin);
  const results = scenarios.map(s => simulate(s, slices));
  const ctx: PlanContext = {input, jobs, scenarios, results, shiftCache: new Map()};
  const status = classify(results, input.coverageComplete);
  buildShiftCache(ctx);
  const shift = searchShift(ctx, scenarios);
  const question = chooseQuestion(ctx, shift);
  const warnings: string[] = [
    input.evidence.some(e => e.sourceRef.startsWith('synthetic:')) ?
      'Synthetic model only. No production network safety guarantee.' :
      'Modeled connectivity only. No production network safety guarantee.',
  ];
  if (!input.coverageComplete) warnings.push('Topology coverage is incomplete; absence of modeled outages is not evidence of safety.');
  for (const e of [...input.evidence].sort((a, b) => compareId(a.id, b.id))) {
    if (e.status === 'STALE' || (e.status === 'VERIFIED' && e.observedAt !== null &&
      e.lastTopologyChangeAt !== null && Date.parse(e.observedAt) < Date.parse(e.lastTopologyChangeAt))) {
      warnings.push(e.title + ' is stale.');
    } else if (e.status === 'MISSING' || e.observedAt === null) warnings.push(e.title + ' is missing.');
    else if (e.status === 'CONFLICTING') warnings.push(e.title + ' has conflicting evidence.');
  }
  if (results.some(r => r.outageMin > 0) && !shift) warnings.push('No feasible single-job delay was found in the permitted windows.');
  return {contractVersion: '1', status, scenarioResults: results, shift, question, warnings};
}
