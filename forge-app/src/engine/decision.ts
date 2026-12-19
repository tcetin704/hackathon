/**
 * Conditional cost and decision explanation for the existing v1 analyzer.
 * This module does not invent evidence, probabilities or maintenance approvals.
 */
import type { AnalyzeInput, AnalyzeResult, RiskStatus, ShiftProposal } from '../shared/types';

export type AnalyzeFunction = (input: AnalyzeInput) => AnalyzeResult;
export type Answer = 'yes' | 'no';

export type PlanState =
  | 'NO_MODELED_OUTAGE'
  | 'FEASIBLE_SINGLE_DELAY'
  | 'NO_FEASIBLE_SINGLE_DELAY'
  | 'INSUFFICIENT_MODEL';

export interface ModeledPlan {
  riskStatus: RiskStatus;
  state: PlanState;
  shift: ShiftProposal | null;
  modeledOutageMinutes: { scenarioId: string; minutes: number }[];
  delayCost: number | null;
}

export interface VerificationOutcome {
  answer: Answer;
  scenarioIds: string[];
  plan: ModeledPlan;
  verificationCost: number | null;
  totalCost: number | null;
  /** Positive means this modeled outcome costs less than delaying immediately. */
  savingsVsImmediate: number | null;
}

export type CostRelation =
  | 'CHEAPER_IN_ALL_ANSWERS'
  | 'CHEAPER_IN_SOME_WITHOUT_EXTRA_COST'
  | 'CHEAPER_IN_SOME_WITH_EXTRA_COST'
  | 'NO_CHEAPER_ANSWER'
  | 'UNDETERMINED';

export interface BreakEvenThreshold {
  lowerCostAnswer: Answer;
  /** Hypothetical probability threshold in [0,1], not a measured probability. */
  requiredProbability: number;
  comparison: 'GREATER_THAN';
  assumption: string;
}

export interface VerificationCostComparison {
  relation: CostRelation;
  immediateDelayCost: number | null;
  minVerificationThenDelayCost: number | null;
  maxVerificationThenDelayCost: number | null;
  bestCaseSavings: number | null;
  worstCaseSavings: number | null;
  breakEven: BreakEvenThreshold | null;
}

export interface VerificationDecisionReport {
  reportVersion: '1';
  serviceId: string;
  currency: string;
  question: AnalyzeResult['question'];
  immediatePlan: ModeledPlan;
  outcomes: VerificationOutcome[];
  costComparison: VerificationCostComparison;
  coverageComplete: boolean;
  warnings: string[];
}

function finiteOrNull(value: number | null): number | null {
  return value === null || !Number.isFinite(value) ? null : value;
}
function safeAdd(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : finiteOrNull(a + b);
}
function safeSubtract(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : finiteOrNull(a - b);
}
function isFiniteNumber(v: number | null): v is number {
  return v !== null && Number.isFinite(v);
}

function describePlan(input: AnalyzeInput, result: AnalyzeResult): ModeledPlan {
  const hasOutage = result.scenarioResults.some(s => s.outageMin > 0);
  let state: PlanState;
  let delayCost: number | null;
  if (!input.coverageComplete || result.status === 'INSUFFICIENT_EVIDENCE') {
    state = 'INSUFFICIENT_MODEL';
    // A conditional candidate may still have a modeled cost, but is not a
    // valid basis for a complete economic comparison.
    delayCost = result.shift ? result.shift.delayCost : null;
  } else if (!hasOutage) {
    state = 'NO_MODELED_OUTAGE';
    delayCost = 0;
  } else if (result.shift && result.shift.modelVerified) {
    state = 'FEASIBLE_SINGLE_DELAY';
    delayCost = result.shift.delayCost;
  } else {
    state = 'NO_FEASIBLE_SINGLE_DELAY';
    delayCost = null;
  }
  return {
    riskStatus: result.status,
    state,
    shift: result.shift,
    modeledOutageMinutes: result.scenarioResults.map(s => ({scenarioId:s.scenarioId, minutes:s.outageMin})),
    delayCost: finiteOrNull(delayCost),
  };
}
function emptyComparison(immediateDelayCost: number | null): VerificationCostComparison {
  return {
    relation: 'UNDETERMINED',
    immediateDelayCost,
    minVerificationThenDelayCost: null,
    maxVerificationThenDelayCost: null,
    bestCaseSavings: null,
    worstCaseSavings: null,
    breakEven: null,
  };
}

/** Compare finite conditional totals, without assigning any scenario likelihood. */
function compareCosts(complete: boolean, immediatePlan: ModeledPlan,
  outcomes: VerificationOutcome[]): VerificationCostComparison {
  const base = emptyComparison(immediatePlan.delayCost);
  if (!complete || outcomes.length !== 2 || !isFiniteNumber(immediatePlan.delayCost) ||
      outcomes.some(o => o.plan.state === 'INSUFFICIENT_MODEL' || !isFiniteNumber(o.totalCost))) return base;
  const immediate = immediatePlan.delayCost;
  const totals = outcomes.map(o => o.totalCost!);
  const min = Math.min(...totals), max = Math.max(...totals);
  const best = safeSubtract(immediate, min), worst = safeSubtract(immediate, max);
  if (best === null || worst === null) return base;
  // Relative tolerance prevents floating point noise from changing a tie classification.
  const eps = Number.EPSILON * 16 * Math.max(1, Math.abs(immediate), Math.abs(min), Math.abs(max));
  const sign = (v: number) => v > eps ? 1 : v < -eps ? -1 : 0;
  let relation: CostRelation;
  if (sign(best) <= 0) relation = 'NO_CHEAPER_ANSWER';
  else if (sign(worst) > 0) relation = 'CHEAPER_IN_ALL_ANSWERS';
  else if (sign(worst) === 0) relation = 'CHEAPER_IN_SOME_WITHOUT_EXTRA_COST';
  else relation = 'CHEAPER_IN_SOME_WITH_EXTRA_COST';
  let breakEven: BreakEvenThreshold | null = null;
  if (relation === 'CHEAPER_IN_SOME_WITH_EXTRA_COST') {
    // E[cost | verify] = p*min + (1-p)*max; solve E[cost] < immediate.
    // This is a sensitivity threshold, not an inference of p.
    const denominator = max - min;
    const p = denominator > 0 ? (max - immediate) / denominator : Number.NaN;
    if (Number.isFinite(p) && p > 0 && p < 1) {
      breakEven = {
        lowerCostAnswer: outcomes.find(o => o.totalCost === min)!.answer,
        requiredProbability: p,
        comparison: 'GREATER_THAN',
        assumption: 'Only if the two modeled answers are exhaustive, probabilities are supplied independently, and the stated costs account for the decision. This threshold is not a probability estimate.',
      };
    }
  }
  return {
    relation,
    immediateDelayCost: immediate,
    minVerificationThenDelayCost: min,
    maxVerificationThenDelayCost: max,
    bestCaseSavings: best,
    worstCaseSavings: worst,
    breakEven,
  };
}

/**
 * Reanalyze each hypothetical answer separately with the exact core algorithm.
 * The supplied analyzer should be the real analyzeMaintenance export, not a
 * frontend mock. It validates the current input and each conditional input.
 *
 * No stored evidence is changed. No answer is accepted as true. No Jira task is
 * created and no maintenance is approved by this function.
 */
export function evaluateVerificationDecision(
  input: AnalyzeInput,
  analyze: AnalyzeFunction,
): VerificationDecisionReport {
  const current = analyze(input);
  const immediatePlan = describePlan(input,current);
  const warnings: string[] = [
    'Conditional modeled costs only; this is not a production network safety guarantee.',
    'The core optimizer chooses minimum feasible delay, not a globally minimum monetary cost.',
    'Verification time, customer outage loss, labor and other costs are not included unless already represented in the provided costs.',
    'No answer probability is assumed or estimated.',
  ];
  const report: VerificationDecisionReport = {
    reportVersion: '1',
    serviceId: input.serviceId,
    currency: input.currency,
    question: current.question,
    immediatePlan,
    outcomes: [],
    costComparison: emptyComparison(immediatePlan.delayCost),
    coverageComplete: input.coverageComplete,
    warnings,
  };
  if (!current.question) {
    warnings.push('No decision-changing binary verification question was found in the supplied model.');
    return report;
  }
  const questionEvidence = input.evidence.find(e => e.id === current.question!.evidenceId);
  if (!questionEvidence?.answerScenarioIds) {
    warnings.push('Verification answer-to-scenario mapping is unavailable.');
    return report;
  }
  const mappings = questionEvidence.answerScenarioIds;
  const answers: Answer[] = ['yes','no'];
  const groups = answers.map(answer => input.scenarios.filter(s => mappings[answer].includes(s.id)));
  // The evaluator must not quietly discard models or assign one world to two answers.
  const ids = groups.flatMap(g => g.map(s => s.id));
  if (groups.some(g => g.length === 0) || new Set(ids).size !== input.scenarios.length ||
      ids.length !== input.scenarios.length) {
    warnings.push('The two modeled answers do not partition all current topology scenarios.');
    return report;
  }
  const verificationCost = questionEvidence.verificationCost ?? null;
  report.outcomes = answers.map((answer, i) => {
    const scenarios = groups[i];
    // Hypothetical narrowing only: do not set evidence VERIFIED or invent timestamp.
    const conditional: AnalyzeInput = {
      ...input,
      scenarios,
    };
    const plan = describePlan(conditional,analyze(conditional));
    const totalCost = safeAdd(verificationCost,plan.delayCost);
    return {
      answer,
      scenarioIds: scenarios.map(s => s.id),
      plan,
      verificationCost,
      totalCost,
      savingsVsImmediate: safeSubtract(immediatePlan.delayCost,totalCost),
    };
  });
  report.costComparison = compareCosts(input.coverageComplete,immediatePlan,report.outcomes);
  if (!input.coverageComplete) warnings.push('Topology coverage is incomplete. Numeric candidate costs, if present, cannot establish a complete comparison.');
  if (verificationCost === null) warnings.push('Verification cost is not supplied.');
  if (immediatePlan.state === 'NO_FEASIBLE_SINGLE_DELAY') warnings.push('No single-job shift is feasible across all current scenarios; conditional findings are not approval.');
  if (report.outcomes.some(o => o.plan.state === 'NO_FEASIBLE_SINGLE_DELAY')) warnings.push('At least one hypothetical answer still has no feasible single-job shift.');
  if (report.costComparison.relation === 'UNDETERMINED') warnings.push('A complete cost comparison is unavailable; do not guess missing costs or feasibility.');
  return report;
}
