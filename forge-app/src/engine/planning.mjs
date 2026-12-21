// Local, read-only planning sandbox. No issue writes or transport dependencies.
import { importNetBoxRecords, normalizeInventory, prepareInventoryAnalysis } from './inventory.ts';
import { scopeServiceGraph } from './scope.ts';
import { buildGraphAnalysisInput } from './graph.ts';
import { analyzeCapacity, optimizeGraphSchedule } from './capacity.ts';
import { validateInput } from './index.ts';

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function integer(value, min, max, field) {
  check(Number.isSafeInteger(value) && value >= min && value <= max,
    field + ' must be a whole number from ' + min + ' to ' + max + '.');
  return value;
}
export const defaults = Object.freeze({
  demand: 7000, perLink: 10000, allowance: 10, rate: 100, cap: 20000,
  customers: 50, countDegraded: false, failure: '', failureStart: 45, failureDuration: 30,
  planA: Object.freeze([0, 30, 0]), planB: Object.freeze([0, 75, 0])
});

export function readExport(text) {
  check(typeof text === 'string' && text.length <= 512000, 'Select an export up to 512 KB.');
  const bundle = JSON.parse(text);
  check(bundle?.format === 'routeguard-netbox-v1' && bundle.snapshot?.source === 'NETBOX',
    'Use the .routeguard.json file from the NetBox exporter.');
  const s = normalizeInventory(bundle.snapshot);
  check(s.nodes.length >= 2 && s.nodes.length <= 500 && s.links.length && s.links.length <= 1000,
    'Choose a smaller, connected service with at least two devices.');
  check(s.nodes.every(n => /^nb-device-\d+$/.test(n.id) && !n.resourceIds.length) &&
    s.links.every(l => /^nb-cable-\d+$/.test(l.id) && l.direction === 'BIDIRECTIONAL' &&
      l.resourceIds.every(r => /^group-\d+$/.test(r))), 'Unexpected topology identifiers.');
  return { ...s, coverageAttested: false };
}

// A fixed 4-hour horizon makes the three alternatives directly comparable.
export function demoModel(fixture) {
  const { snapshot } = importNetBoxRecords(fixture.records, fixture.metadata);
  return { snapshot, plan: fixture.plan, policy: fixture.policy, synthetic: true };
}
export function importedModel(snapshot, selection, now = new Date().toISOString()) {
  const s = normalizeInventory(snapshot);
  const { from, to, resources, attested } = selection;
  check(from !== to && [from, to].every(id => s.nodes.some(n => n.id === id)), 'Choose two different endpoints.');
  check(Array.isArray(resources) && resources.length === 3 && resources[0], 'Choose a resource for the first job.');
  const known = new Set(s.links.flatMap(l => ['link:' + l.id, ...l.resourceIds]));
  const jobs = [];
  resources.forEach((r, i) => {
    if (!r) return;
    check(known.has(r), 'Unknown maintenance resource.');
    jobs.push({ id: 'J10' + (i + 1), issueKey: 'SIM-' + (i + 1), startMin: [0,30,45][i],
      durationMin: 60, maxDelayMin: 90, affectedResourceIds: [r], sourceVersion: s.snapshotId });
  });
  return {
    snapshot: { ...s, coverageAttested: attested === true },
    plan: { contractVersion: '1', serviceId: s.scopeId, inventorySnapshotId: s.snapshotId,
      sourceNodeId: from, targetNodeId: to, horizonStart: now, horizonMin: 240, stepMin: 15, currency: 'TRY',
      hypotheses: [], evidence: [], hypothesisCoverageComplete: true, jobs },
    policy: { asOf: now, maxSnapshotAgeMin: 60, maxPhysicalAgeMin: 1440 }, synthetic: false
  };
}

function validatePolicy(p) {
  integer(p.allowance, 0, 100000, 'Remaining allowance');
  integer(p.rate, 0, 10000000, 'Service credit per minute');
  integer(p.cap, 0, 1000000000, 'Remaining credit cap');
  integer(p.customers, 1, 10000000, 'Affected customers');
  check(typeof p.countDegraded === 'boolean', 'Invalid degradation policy.');
}

// Credits use a service-wide rate. Count each qualifying minute once within one world.
export function slaImpact(world, p, complete) {
  validatePolicy(p);
  if (!complete || world.insufficientMin > 0) return null;
  const countedMin = world.noRouteMin + (p.countDegraded ? world.shortfallMin : 0);
  const excessMin = Math.max(0, countedMin - p.allowance);
  return { countedMin, excessMin, credit: Math.min(p.cap, excessMin * p.rate),
    customerOutageMin: world.noRouteMin * p.customers };
}
function runPlan(source, profile, p, title, delays) {
  check(Array.isArray(delays) && delays.length === 3, 'Supply three delay values.');
  for (const delay of delays) {
    integer(delay, 0, 90, 'Delay');
    check(delay % 15 === 0, 'Choose a delay in 15-minute increments.');
  }
  const jobs = source.jobs.map(j => {
    const delay = delays[['J101','J102','J103'].indexOf(j.id)];
    check(delay <= j.maxDelayMin, 'Delay outside allowed window.');
    return { ...j, startMin: j.startMin + delay, maxDelayMin: 0 };
  });
  if (p.failure) jobs.push({ id: 'Fault', issueKey: 'SIM-FAULT', startMin: p.failureStart,
    durationMin: p.failureDuration, maxDelayMin: 0, sourceVersion: profile.topologyVersion,
    affectedResourceIds: [p.failure] });
  const graph = { ...source, jobs };
  const report = analyzeCapacity(graph, profile, profile.topologyVersion, buildGraphAnalysisInput, validateInput);
  const worlds = report.scenarios.map(w => ({ ...w, sla: slaImpact(w, p, report.coverageComplete) }));
  const worstCredit = report.coverageComplete ? Math.max(...worlds.map(w => w.sla.credit)) : null;
  return { title, jobs, worlds, worstCredit, status: report.status,
    maxOutage: Math.max(...worlds.map(w => w.noRouteMin)),
    maxDegraded: report.coverageComplete ? Math.max(...worlds.map(w => w.shortfallMin)) : null };
}

export function comparePlans(model, options = {}) {
  const p = { ...defaults, ...options };
  integer(p.demand, 1, 1000000, 'Demand');
  integer(p.perLink, 1, 1000000, 'Assumed bandwidth');
  validatePolicy(p);
  const { snapshot, plan, policy } = model;
  const prepared = prepareInventoryAnalysis(snapshot, plan, policy);
  const { graph, report } = scopeServiceGraph(prepared.graph);
  check(report.fitsGraphSizeLimits, 'Select a corridor with at most 32 devices and 96 links.');
  const input = buildGraphAnalysisInput(graph);
  const mapped = new Set(input.scenarios.flatMap(s => s.paths.flatMap(path => path.resourceIds)));
  for (const job of graph.jobs) check(job.affectedResourceIds.every(r => mapped.has(r)),
    job.id + ' is outside the selected service. Choose a resource on a route between the endpoints.');
  if (p.failure !== '') {
    check(typeof p.failure === 'string' && mapped.has(p.failure), 'Choose a fault on the selected service.');
    integer(p.failureStart, 0, 239, 'Fault start');
    integer(p.failureDuration, 1, 240 - p.failureStart, 'Fault duration');
  }
  // Uniform capacity is a what-if assumption made at the scenario clock, never observed traffic.
  const profile = { serviceId: graph.serviceId, topologyVersion: snapshot.snapshotId,
    asOf: policy.asOf, maxAgeMin: 60, coverageAttested: true, demandMbps: p.demand,
    demandObservedAt: policy.asOf, links: graph.links.map(l => ({ linkId: l.id, capacityMbps: p.perLink,
      reservedMbps: 0, observedAt: policy.asOf, lastChangedAt: snapshot.capturedAt })) };
  const plans = [runPlan(graph, profile, p, 'Original', [0,0,0]),
    runPlan(graph, profile, p, 'Plan A', p.planA), runPlan(graph, profile, p, 'Plan B', p.planB)];
  return { plans, graph, assessment: prepared.assessment, synthetic: model.synthetic, settings: p,
    sourceNodes: snapshot.nodes.length, capturedAt: snapshot.capturedAt,
    scenarios: input.scenarios.map(s => ({ id: s.id, paths: s.paths })) };
}


// Search on the same scoped graph and assumed capacities as the comparison.
export function optimizePlanner(model, options = {}) {
  const initial=comparePlans(model,options);
  const {graph,settings:p}=initial;
  const {snapshot,policy}=model;
  const profile={serviceId:graph.serviceId,topologyVersion:snapshot.snapshotId,
    asOf:policy.asOf,maxAgeMin:60,coverageAttested:true,demandMbps:p.demand,
    demandObservedAt:policy.asOf,links:graph.links.map(l=>({linkId:l.id,capacityMbps:p.perLink,
      reservedMbps:0,observedAt:policy.asOf,lastChangedAt:snapshot.capturedAt}))};
  const jobs=[...graph.jobs,...initial.plans[0].jobs.filter(j=>j.id==='Fault')];
  const search=optimizeGraphSchedule({...graph,jobs},profile,profile.topologyVersion,{maxCandidates:3000,maxMovedJobs:2});
  if(!search.plan?.modelVerified)return {search,comparison:null};
  const delays=['J101','J102','J103'].map(id=>search.plan.moves.find(m=>m.jobId===id)?.delayMin??0);
  const comparison=comparePlans(model,{...options,planB:delays});
  const verified=comparison.plans[2];
  check(verified.status==='FEASIBLE_IN_ALL_MODELED_WORLDS'&&verified.maxOutage===0&&verified.maxDegraded===0,
    'Optimized Plan B failed the comparison recheck.');
  return {search,comparison,delays};
}
