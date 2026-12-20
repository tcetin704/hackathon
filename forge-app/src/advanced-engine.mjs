// Read-only analysis of server-owned synthetic fixtures. No Jira writes.
import { importNetBoxRecords, normalizeInventory, prepareInventoryAnalysis, compareInventorySnapshots } from './engine/inventory.ts';
import { scopeServiceGraph } from './engine/scope.ts';
import { buildGraphAnalysisInput } from './engine/graph.ts';
import { analyzeMaintenance, validateInput } from './engine/index.ts';
import { optimizeMaintenanceSchedule } from './engine/scheduler.ts';
import { analyzeCapacity } from './engine/capacity.ts';
import { evaluateEvidenceCosts } from './engine/evidence-cost.ts';
import { evaluateVerificationDecision } from './engine/decision.ts';

const sizes = [5, 100, 500, 1000];
const choices = ['unified', 'capacity', 'stale'];
const error = (code, message) => ({ ok: false, error: { code, message } });
function summarizeScope(report) {
  const { removedNodeIds, removedLinkIds, ...rest } = report;
  return { ...rest, removedNodes: removedNodeIds.length, removedLinks: removedLinkIds.length };
}
function extendSnapshot(snapshot, count) {
  const copy = structuredClone(snapshot);
  let previous = copy.nodes[0].id;
  for (let i = copy.nodes.length; i < count; i++) {
    const id = 'demo-spur-' + i;
    copy.nodes.push({ id, name: id });
    copy.links.push({ id: 'demo-spur-link-' + i, from: previous, to: id, direction: 'BIDIRECTIONAL',
      resourceIds: ['demo-duct-' + i], lastChangedAt: '2026-12-19T09:00:00Z', physicalVerifiedAt: '2026-12-19T10:00:00Z' });
    previous = id;
  }
  return normalizeInventory(copy);
}
function capacityFor(graph, profile, version) {
  return analyzeCapacity(graph, profile, version, buildGraphAnalysisInput, validateInput);
}
function graphView(graph, input) {
  return { nodes: graph.nodes, links: graph.links, sourceNodeId: graph.sourceNodeId, targetNodeId: graph.targetNodeId,
    jobs: graph.jobs, horizonStart: graph.horizonStart,
    scenarios: input.scenarios.map(s => ({ id: s.id, paths: s.paths.map(p => ({ id: p.id, resourceIds: p.resourceIds })) })) };
}
function assessProposal(graph, schedule, profile, version) {
  if (!schedule.plan || !schedule.plan.modelVerified) return null;
  const moves = new Map(schedule.plan.moves.map(m => [m.jobId, m.newStartMin]));
  const revisedGraph = { ...graph, jobs: graph.jobs.map(j => ({ ...j, startMin: moves.get(j.id) ?? j.startMin })) };
  const connectivity = analyzeMaintenance(buildGraphAnalysisInput(revisedGraph));
  const capacity = capacityFor(revisedGraph, profile, version);
  return { connectivity, capacity, modelFeasible: connectivity.status === 'SAFE_IN_MODEL' &&
    capacity.status === 'FEASIBLE_IN_ALL_MODELED_WORLDS' };
}
export function runAdvancedDemo(payload, fixtures) {
  const mode = payload?.mode ?? 'unified';
  const nodeCount = payload?.nodeCount ?? 5;
  const demandMbps = payload?.demandMbps ?? 7000;
  if (!choices.includes(mode) || !sizes.includes(nodeCount) ||
    !Number.isSafeInteger(demandMbps) || demandMbps < 1 || demandMbps > 100000) {
    return error('INVALID_INPUT', 'Select an available demo, node count, and integral demand from 1 to 100000 Mbps.');
  }
  const started = performance.now();
  try {
    if (mode === 'capacity') {
      const f = structuredClone(fixtures.capacity);
      f.profile.demandMbps = demandMbps;
      const input = buildGraphAnalysisInput(f.graph);
      const connectivity = analyzeMaintenance(input);
      const capacity = capacityFor(f.graph, f.profile, f.expectedTopologyVersion);
      return { ok: true, mode, synthetic: true, graph: graphView(f.graph, input), connectivity, capacity,
        inventory: null, scope: null, costs: null, schedule: null, proposal: null, elapsedMs: performance.now() - started };
    }
    const f = structuredClone(fixtures.inventory);
    if (mode === 'stale') f.policy.maxPhysicalAgeMin = 1;
    const imported = importNetBoxRecords(f.records, f.metadata);
    const snapshot = extendSnapshot(imported.snapshot, nodeCount);
    const { graph, assessment } = prepareInventoryAnalysis(snapshot, f.plan, f.policy);
    const scoped = scopeServiceGraph(graph);
    if (!scoped.report.fitsGraphSizeLimits) return error('LIMIT_EXCEEDED', 'Relevant service topology exceeds graph bounds.');
    const input = buildGraphAnalysisInput(scoped.graph);
    validateInput(input);
    const connectivity = analyzeMaintenance(input);
    const schedule = optimizeMaintenanceSchedule(input, analyzeMaintenance, { maxMovedJobs: 2, maxCandidates: 3000 });
    // Explicit illustrative capacity observations for the same snapshot and retained links.
    const profile = { serviceId: scoped.graph.serviceId, topologyVersion: snapshot.snapshotId,
      asOf: f.policy.asOf, maxAgeMin: 60, coverageAttested: true, demandMbps,
      demandObservedAt: f.metadata.capturedAt, links: scoped.graph.links.map(l => ({
        linkId: l.id, capacityMbps: 10000, reservedMbps: 0, observedAt: f.metadata.capturedAt,
        lastChangedAt: '2026-12-19T09:00:00Z' })) };
    const capacity = capacityFor(scoped.graph, profile, snapshot.snapshotId);
    const costs = evaluateEvidenceCosts(input, fixtures.costs, 'synthetic-plan-1', analyzeMaintenance, evaluateVerificationDecision, validateInput);
    const proposal = assessProposal(scoped.graph, schedule, profile, snapshot.snapshotId);
    const changedRecords = structuredClone(f.records);
    changedRecords.cables[0].custom_fields.routeguard_srlg_ids.push('demo-new-duct');
    changedRecords.cables[0].last_updated = '2026-12-19T12:15:00Z';
    const changed = importNetBoxRecords(changedRecords, { ...f.metadata,
      snapshotId: 'synthetic-netbox-2', capturedAt: '2026-12-19T12:20:00Z' }).snapshot;
    const next = extendSnapshot(changed, nodeCount);
    const drift = compareInventorySnapshots(snapshot, next);
    return { ok: true, mode, synthetic: true, graph: graphView(scoped.graph, input), connectivity, capacity, costs, schedule, proposal,
      inventory: { snapshotId: snapshot.snapshotId, capturedAt: snapshot.capturedAt, asOf: f.policy.asOf,
        nodes: snapshot.nodes.length, links: snapshot.links.length, warnings: imported.warnings, assessment, drift },
      scope: summarizeScope(scoped.report), elapsedMs: performance.now() - started };
  } catch (e) {
    if (['INVALID_INPUT', 'LIMIT_EXCEEDED', 'STALE_INPUT'].includes(e?.code)) return error(e.code, e.message);
    return error('INTEGRATION_ERROR', 'Advanced analysis unavailable.');
  }
}
