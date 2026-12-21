/**
 * Convert an explicitly supplied network graph + binary evidence hypotheses
 * into the existing v1 path/scenario analysis contract. No discovery or
 * probabilistic inference is performed; hypotheses are provided by the caller.
 */
import type { AnalyzeInput, Evidence, NetworkPath, TopologyScenario } from '../shared/types';

export const GRAPH_LIMITS = Object.freeze({
  nodes: 32,
  links: 96,
  hypotheses: 32,
  scenarios: 8,
  pathsPerScenario: 64,
  traversalStepsPerScenario: 100_000,
  resourcesPerPath: 128,
  resourcesPerElement: 128,
  idLength: 80,
});

export type Answer = 'yes' | 'no';

export interface GraphNode {
  id: string;
  name: string;
  /** Additional physical/site/power dependencies; node:<id> is always included. */
  resourceIds?: string[];
}
export interface GraphLink {
  id: string;
  from: string;
  to: string;
  direction: 'DIRECTED' | 'BIDIRECTIONAL';
  /** Additional physical/SRLG dependencies; link:<id> is always included. */
  resourceIds?: string[];
}
export interface PhysicalAlternative {
  /** Replace the extra physical resources, not the intrinsic link/node identity. */
  linkResourceOverrides?: Record<string, string[]>;
  nodeResourceOverrides?: Record<string, string[]>;
  disabledLinkIds?: string[];
}
export interface EvidenceHypothesis {
  evidenceId: string;
  yes: PhysicalAlternative;
  no: PhysicalAlternative;
  /** Only authoritative when evidence is currently VERIFIED. */
  resolvedAnswer?: Answer;
}
export interface GraphMaintenanceInput extends Omit<AnalyzeInput, 'scenarios' | 'coverageComplete'> {
  sourceNodeId: string;
  targetNodeId: string;
  nodes: GraphNode[];
  links: GraphLink[];
  /** Declare whether the inventory and listed alternatives cover the model. */
  hypothesisCoverageComplete: boolean;
  hypotheses: EvidenceHypothesis[];
}

export type GraphBuildErrorCode = 'INVALID_INPUT' | 'LIMIT_EXCEEDED';
export class GraphBuildError extends Error {
  readonly code: GraphBuildErrorCode;
  constructor(code: GraphBuildErrorCode, message: string) {
    super(message);
    this.name = 'GraphBuildError';
    this.code = code;
  }
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new GraphBuildError('INVALID_INPUT', message);
}
function limit(condition: unknown, message: string): asserts condition {
  if (!condition) throw new GraphBuildError('LIMIT_EXCEEDED', message);
}
const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
const isId = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= GRAPH_LIMITS.idLength;
const uniqueSorted = (v: readonly string[]): string[] => [...new Set(v)].sort(compare);
function encodeId(id: string): string {
  try { return encodeURIComponent(id); }
  catch { throw new GraphBuildError('INVALID_INPUT', 'Identifier contains invalid Unicode.'); }
}

function checkResources(v: unknown, label: string): asserts v is string[] {
  check(Array.isArray(v) && Array.from(v).every(isId), label + ' must be a list of resource IDs.');
  limit(v.length <= GRAPH_LIMITS.resourcesPerElement, label + ' exceeds the resource limit.');
  check(new Set(v).size === v.length, label + ' contains a duplicate resource ID.');
}
function currentVerified(e: Evidence): boolean {
  if (e.status !== 'VERIFIED' || !e.observedAt) return false;
  const observed = Date.parse(e.observedAt);
  if (!Number.isFinite(observed)) return false;
  if (e.lastTopologyChangeAt === null) return true;
  const changed = Date.parse(e.lastTopologyChangeAt);
  return Number.isFinite(changed) && observed >= changed;
}

type Branch = { evidenceId: string; answer: Answer; alternative: PhysicalAlternative };
type GraphLookups = {
  nodes: Map<string, GraphNode>;
  links: Map<string, GraphLink>;
  evidence: Map<string, Evidence>;
  hypotheses: EvidenceHypothesis[];
};

function validateAlternative(value: PhysicalAlternative, lookups: GraphLookups): void {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Alternative must be an object.');
  const groups: [Record<string, string[]> | undefined, Map<string, GraphNode | GraphLink>, string][] = [
    [value.linkResourceOverrides, lookups.links, 'link'],
    [value.nodeResourceOverrides, lookups.nodes, 'node'],
  ];
  for (const [overrides, items, label] of groups) {
    if (overrides === undefined) continue;
    check(overrides && typeof overrides === 'object' && !Array.isArray(overrides), 'Invalid ' + label + ' overrides.');
    for (const [id, resources] of Object.entries(overrides)) {
      check(items.has(id), 'Unknown ' + label + ' override: ' + id);
      checkResources(resources, label + ' override ' + id);
    }
  }
  if (value.disabledLinkIds !== undefined) {
    checkResources(value.disabledLinkIds, 'disabledLinkIds');
    for (const id of value.disabledLinkIds) check(lookups.links.has(id), 'Unknown disabled link: ' + id);
  }
}

function validateGraph(x: GraphMaintenanceInput): GraphLookups {
  check(x && typeof x === 'object' && !Array.isArray(x), 'Graph input must be an object.');
  check(typeof x.hypothesisCoverageComplete === 'boolean', 'hypothesisCoverageComplete must be boolean.');
  check(Array.isArray(x.nodes) && Array.isArray(x.links) && Array.isArray(x.hypotheses) &&
    Array.isArray(x.evidence) && Array.isArray(x.jobs), 'Graph arrays are missing.');
  limit(x.nodes.length <= GRAPH_LIMITS.nodes, 'Node limit exceeded.');
  limit(x.links.length <= GRAPH_LIMITS.links, 'Link limit exceeded.');
  limit(x.hypotheses.length <= GRAPH_LIMITS.hypotheses, 'Hypothesis limit exceeded.');
  limit(x.evidence.length <= 128, 'Evidence limit exceeded.');
  const nodes = new Map<string, GraphNode>();
  for (const node of x.nodes) {
    check(node && isId(node.id) && isId(node.name), 'Invalid graph node.');
    check(!nodes.has(node.id), 'Duplicate node: ' + node.id);
    if (node.resourceIds !== undefined) checkResources(node.resourceIds, 'node.resourceIds');
    nodes.set(node.id, node);
  }
  check(nodes.has(x.sourceNodeId) && nodes.has(x.targetNodeId) &&
    x.sourceNodeId !== x.targetNodeId, 'Source and target must be distinct known nodes.');
  const links = new Map<string, GraphLink>();
  for (const link of x.links) {
    check(link && isId(link.id), 'Invalid graph link.');
    check(!links.has(link.id), 'Duplicate link: ' + link.id);
    check(nodes.has(link.from) && nodes.has(link.to) && link.from !== link.to,
      'Invalid endpoints on link ' + link.id);
    check(link.direction === 'DIRECTED' || link.direction === 'BIDIRECTIONAL',
      'Invalid link direction on ' + link.id);
    if (link.resourceIds !== undefined) checkResources(link.resourceIds, 'link.resourceIds');
    links.set(link.id, link);
  }
  const evidence = new Map<string, Evidence>();
  for (const e of x.evidence) {
    check(e && isId(e.id), 'Invalid evidence ID.');
    check(!evidence.has(e.id), 'Duplicate evidence: ' + e.id);
    evidence.set(e.id, e);
  }
  const used = new Set<string>();
  const hypotheses = [...x.hypotheses];
  const lookups = {nodes, links, evidence, hypotheses};
  for (const h of hypotheses) {
    check(h && isId(h.evidenceId) && evidence.has(h.evidenceId), 'Unknown hypothesis evidence.');
    check(!used.has(h.evidenceId), 'Duplicate hypothesis for ' + h.evidenceId);
    used.add(h.evidenceId);
    if (h.resolvedAnswer !== undefined) check(h.resolvedAnswer === 'yes' || h.resolvedAnswer === 'no',
      'Invalid resolved answer for ' + h.evidenceId);
    const e = evidence.get(h.evidenceId)!;
    if (currentVerified(e)) check(h.resolvedAnswer !== undefined,
      'Verified hypothesis needs an explicit answer: ' + h.evidenceId);
    validateAlternative(h.yes, lookups);
    validateAlternative(h.no, lookups);
  }
  hypotheses.sort((a, b) => compare(a.evidenceId, b.evidenceId));
  return lookups;
}

function enumerateHypotheses(lookups: GraphLookups): Branch[][] {
  let worlds: Branch[][] = [[]];
  for (const h of lookups.hypotheses) {
    const e = lookups.evidence.get(h.evidenceId)!;
    const answers: Answer[] = currentVerified(e) ? [h.resolvedAnswer!] : ['yes', 'no'];
    limit(worlds.length * answers.length <= GRAPH_LIMITS.scenarios,
      'More than 8 possible topologies. Resolve evidence or group hypotheses explicitly.');
    worlds = worlds.flatMap(world => answers.map(answer => [
      ...world, {evidenceId: h.evidenceId, answer, alternative: h[answer]},
    ]));
  }
  return worlds;
}

type CombinedPhysicalModel = {
  linkOverrides: Map<string, string[]>;
  nodeOverrides: Map<string, string[]>;
  disabledLinks: Set<string>;
};

function mergeOverrides(target: Map<string, string[]>, source: Record<string, string[]> | undefined): void {
  if (source === undefined) return;
  for (const [id, resources] of Object.entries(source)) {
    const sorted = uniqueSorted(resources);
    const previous = target.get(id);
    // Do not silently choose one contradictory physical hypothesis.
    check(previous === undefined || JSON.stringify(previous) === JSON.stringify(sorted),
      'Conflicting physical overrides for ' + id + '. Supply mutually consistent hypotheses.');
    target.set(id, sorted);
  }
}
function combineBranches(world: Branch[]): CombinedPhysicalModel {
  const linkOverrides = new Map<string, string[]>();
  const nodeOverrides = new Map<string, string[]>();
  const disabledLinks = new Set<string>();
  for (const {alternative} of world) {
    mergeOverrides(linkOverrides, alternative.linkResourceOverrides);
    mergeOverrides(nodeOverrides, alternative.nodeResourceOverrides);
    for (const id of alternative.disabledLinkIds ?? []) disabledLinks.add(id);
  }
  return {linkOverrides, nodeOverrides, disabledLinks};
}

type Arc = { to: string; link: GraphLink };

/** Enumerate simple source-to-target routes, including parallel links and direction. */
function enumeratePaths(x: GraphMaintenanceInput, lookups: GraphLookups,
  model: CombinedPhysicalModel, scenarioId: string): NetworkPath[] {
  const adjacency = new Map<string, Arc[]>();
  for (const id of lookups.nodes.keys()) adjacency.set(id, []);
  for (const link of lookups.links.values()) {
    if (model.disabledLinks.has(link.id)) continue;
    adjacency.get(link.from)!.push({to: link.to, link});
    if (link.direction === 'BIDIRECTIONAL') adjacency.get(link.to)!.push({to: link.from, link});
  }
  for (const arcs of adjacency.values()) arcs.sort((a, b) =>
    compare(a.link.id,b.link.id) || compare(a.to,b.to));
  const routes: NetworkPath[] = [];
  const visited = new Set([x.sourceNodeId]);
  let steps = 0;
  function walk(current: string, nodeIds: string[], linkIds: string[]): void {
    limit(++steps <= GRAPH_LIMITS.traversalStepsPerScenario, 'Graph traversal limit exceeded.');
    if (current === x.targetNodeId) {
      limit(routes.length < GRAPH_LIMITS.pathsPerScenario, 'More than 64 routes; reduce topology scope.');
      const resources: string[] = [];
      for (const id of nodeIds) resources.push('node:' + id,
        ...(model.nodeOverrides.get(id) ?? lookups.nodes.get(id)!.resourceIds ?? []));
      for (const id of linkIds) resources.push('link:' + id,
        ...(model.linkOverrides.get(id) ?? lookups.links.get(id)!.resourceIds ?? []));
      const resourceIds = uniqueSorted(resources);
      limit(resourceIds.length <= GRAPH_LIMITS.resourcesPerPath, 'A route exceeds the resource limit.');
      const routeId = 'route:' + linkIds.map(encodeId).join('>');
      limit(routeId.length <= 4096, 'Route identifier exceeds the v1 contract length.');
      routes.push({
        id: routeId,
        name: nodeIds.map(id => lookups.nodes.get(id)!.name).join(' → '),
        resourceIds,
      });
      return;
    }
    for (const arc of adjacency.get(current)!) {
      if (visited.has(arc.to)) continue;
      visited.add(arc.to);
      walk(arc.to, [...nodeIds, arc.to], [...linkIds, arc.link.id]);
      visited.delete(arc.to);
    }
  }
  walk(x.sourceNodeId, [x.sourceNodeId], []);
  // The v1 path contract cannot represent a pre-existing disconnected service.
  // Returning an empty path array would be ambiguous; reject instead of claiming safety.
  check(routes.length > 0, 'No baseline route in ' + scenarioId + '; assess an already disconnected service separately.');
  return routes.sort((a, b) => compare(a.id, b.id));
}

/**
 * Produce a v1 AnalyzeInput that can be passed directly into analyzeMaintenance.
 * Shared contract fields stay unchanged. The graph is converted, not mutated.
 */
export function buildGraphAnalysisInput(x: GraphMaintenanceInput): AnalyzeInput {
  const lookups = validateGraph(x);
  const worlds = enumerateHypotheses(lookups);
  const scenarioAnswerIds = new Map<string, {yes: string[]; no: string[]}>();
  for (const h of lookups.hypotheses) scenarioAnswerIds.set(h.evidenceId, {yes: [], no: []});
  const scenarios: TopologyScenario[] = worlds.map(world => {
    const id = world.length === 0 ? 'base' : 'world:' +
      world.map(b => encodeId(b.evidenceId) + '=' + b.answer).join(';');
    limit(id.length <= 4096, 'Scenario identifier exceeds the v1 contract length.');
    for (const b of world) scenarioAnswerIds.get(b.evidenceId)![b.answer].push(id);
    return {
      id,
      name: world.length === 0 ? 'Declared base topology' : world.map(b => b.evidenceId + ':' + b.answer).join(' | '),
      evidenceIds: [...lookups.evidence.keys()].sort(compare),
      paths: enumeratePaths(x, lookups, combineBranches(world), id),
    };
  });
  const evidence = x.evidence.map(original => {
    // Old answer mappings belong to an earlier scenario list and cannot be reused.
    const {answerScenarioIds: _old, ...base} = original;
    const answerScenarioIds = scenarioAnswerIds.get(original.id);
    return answerScenarioIds ? {...base, answerScenarioIds} : base;
  });
  const unresolvedUnmodeled = evidence.some(e => !currentVerified(e) && !scenarioAnswerIds.has(e.id));
  return {
    contractVersion: x.contractVersion,
    serviceId: x.serviceId,
    horizonStart: x.horizonStart,
    horizonMin: x.horizonMin,
    stepMin: x.stepMin,
    currency: x.currency,
    coverageComplete: x.hypothesisCoverageComplete && !unresolvedUnmodeled,
    scenarios,
    evidence,
    jobs: x.jobs.map(job => {
      check(job && Array.isArray(job.affectedResourceIds), 'Invalid maintenance job resources.');
      return {...job, affectedResourceIds: [...job.affectedResourceIds]};
    }),
  };
}

/** Graph-native worlds: exact resource failures without enumerating simple paths.
 * All possible resource identities are retained to distinguish irrelevant jobs
 * from unknown resources. No inventory completeness inference. */
export function compileGraphWorlds(x: GraphMaintenanceInput) {
  const lookups = validateGraph(x);
  const knownResources = new Set<string>();
  for (const n of x.nodes) for (const r of ['node:'+n.id,...(n.resourceIds??[])]) knownResources.add(r);
  for (const l of x.links) for (const r of ['link:'+l.id,...(l.resourceIds??[])]) knownResources.add(r);
  for (const h of x.hypotheses) for (const a of [h.yes,h.no])
    for (const values of [a.nodeResourceOverrides,a.linkResourceOverrides])
      for (const rs of Object.values(values??{})) for (const r of rs) knownResources.add(r);
  const unmapped = [...new Set(x.jobs.flatMap(j=>j.affectedResourceIds).filter(r=>!knownResources.has(r)))].sort(compare);
  const worlds = enumerateHypotheses(lookups).map(world=>{
    const model=combineBranches(world);
    return {id:world.length===0?'base':'world:'+world.map(b=>encodeId(b.evidenceId)+'='+b.answer).join(';'),
      nodes:x.nodes.map(n=>({...n,resourceIds:['node:'+n.id,...(model.nodeOverrides.get(n.id)??n.resourceIds??[])]})),
      links:x.links.filter(l=>!model.disabledLinks.has(l.id)).map(l=>({...l,
        resourceIds:['link:'+l.id,...(model.linkOverrides.get(l.id)??l.resourceIds??[])]}))};
  });
  const unresolved=x.evidence.some(e=>!currentVerified(e)&&!x.hypotheses.some(h=>h.evidenceId===e.id));
  return {worlds,unmapped,coverageComplete:x.hypothesisCoverageComplete&&!unresolved&&unmapped.length===0};
}
