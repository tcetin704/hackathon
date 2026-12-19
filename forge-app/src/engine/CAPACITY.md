# CapacityGuard v6 — residual bandwidth feasibility

## Purpose and scope

RouteGuard v1–v5 evaluates modeled route availability through maintenance
windows. CapacityGuard is an additional read-only decision-support module.
It measures whether a single service's demand can be carried by the surviving
topology, with bounded explicit assumptions. Existing shared types and engine
functions are unchanged.

The algorithm uses graph-generated worlds (including SRLG hypotheses) and
half-open maintenance time slices. For each world and slice it removes paths
that intersect the resources affected by active jobs. The surviving path union
defines the directed service subgraph. Edmonds–Karp maximum flow computes the
maximum splittable service traffic over link residual capacity:
capacityMbps minus reservedMbps, clamped to zero.

Shared physical link IDs are counted once, even if they appear on many paths.
Bidirectional links allow flow either way; opposite flows can be canceled for a
single commodity without changing node balance or total delivery. Background
reservations must cover both directions when a shared pool is modeled.
Physical dependency IDs are shared failure domains, not separate bandwidth
pools. If multiple links actually share a capacity pool, this profile cannot
establish feasibility until that dependency is modeled appropriately.

## Integration (server-side, separate response)

```ts
import { analyzeCapacity } from './engine/capacity';
import { buildGraphAnalysisInput } from './engine/graph';
import { validateInput } from './engine/index';

const report = analyzeCapacity(
  graph, profile, authoritativeTopologyVersion,
  buildGraphAnalysisInput, validateInput
);
```

If using InventorySync, prepare graph via prepareInventoryAnalysis. Bind the
profile and plan to the same immutable inventory snapshot ID. Set
authoritativeTopologyVersion from trusted storage, not from client payload.
For another inventory version, reconstruct the graph and update/review profile
and evidence. Map CapacityError (INVALID_INPUT, LIMIT_EXCEEDED or STALE_INPUT)
as well as GraphBuildError and AnalysisError to the resolver error envelope.

Do not change the existing AnalyzeResponse. Use a separate read-only capacity
resolver and include the report as its own typed response. Recompute on any
proposed job shift or schedule before displaying a capacity-feasible plan.
Existing v1/v4 connectivity optimizers do not optimize capacity and must not
automatically approve a plan if capacity is insufficient or unknown.

## Profile fields

- serviceId, topologyVersion: identifiers matching the trusted graph/snapshot.
- asOf: trusted evaluation timestamp (explicit UTC offset or Z).
- maxAgeMin: maximum age of telemetry/demand evidence (operator policy).
- coverageAttested: operator/backend confirms demand, bandwidth and reservation
  model is appropriate for the entire analysis horizon.
- demandMbps: integer service demand, or null if unknown.
- demandObservedAt: timestamp of demand evidence, or null.
- links: one record per physical graph link (linkId, capacityMbps,
  reservedMbps, observedAt, lastChangedAt). All bandwidth in integer Mbps.
  Unknown capacity/reservation/timestamp is represented by null.
  reservedMbps is other traffic plus operator-defined headroom, excluding this
  analyzed service; it must be valid for the whole horizon. Do not infer it from
  a single live sample without validating the forecast assumption.

Missing, stale or changed-since-observed records on surviving routes make
capacity uncertain. Missing demand or unattested coverage also prevents a
complete result. An unmapped maintenance resource is treated conservatively as
incomplete. A version mismatch is rejected. Server must enforce permissions,
check latest snapshot and data freshness before acting, and cannot accept
self-attestation from arbitrary uploaded or client-controlled data.

## UI output

Overall status: FEASIBLE_IN_ALL_MODELED_WORLDS, RISK_IN_MODELED_WORLDS,
or INSUFFICIENT_EVIDENCE. Each scenario has timeline intervals with:
- FEASIBLE_IN_MODEL, CAPACITY_SHORTFALL_IN_MODEL, NO_ROUTE_IN_MODEL,
  INSUFFICIENT_EVIDENCE
- demandMbps, maxDeliverableMbps, shortfallMbps, missingLinkIds
- activeJobIds, survivingPathIds, exampleFlows, bottleneckLinkIds

Show route outage and capacity shortfall separately. noRouteMin and
shortfallMin are separate counts (the latter only counts connected slices
with modeled capacity shortfall). insufficientMin counts uncertain connected
slices. A modeled disconnection remains visible even if overall coverage is
incomplete. maxDeliverableMbps is null when a surviving link is unknown;
knownCapacityLowerBoundMbps is the max flow on known links only, within the
stated topology. shortfallMbps is null when demand or maximum is unknown.
Display any numeric results for incomplete coverage as conditional on the
supplied model. bottleneckLinkIds describes a deterministic minimum cut when
all relevant link capacities are known. exampleFlows is a maximum-flow
assignment, not actual or forecast per-link utilization. It may carry more
than demand because the engine computes total available capacity.

## Limitations

No actual traffic routing, ECMP hash distribution, QoS, BGP/MPLS convergence,
oversubscription of node switching capacity, multi-service traffic allocation,
or live telemetry is simulated. Demand is assumed splittable and constant for
the horizon. Reservations are constant, conservative estimates of background
traffic and headroom. A mathematical feasible flow means some assignment is
possible, which may be unreachable under network routing policy. Any product
claim beyond this model needs verified routing/telemetry and operator review.

Graph bounds remain 32 nodes, 96 links, 64 paths per world, 8 worlds, 24 jobs.
Individual capacity/demand bounds are 1 billion Mbps, keeping arithmetic exact.
This release does not automatically find a capacity-optimal maintenance
schedule; use the existing schedule proposals and explicitly recheck each
proposed schedule with this module.

## Run the demo and tests

```powershell
node forge-app/src/engine/capacity-demo.mjs
node --test forge-app/src/engine/tests/capacity.test.mjs
```

Synthetic fixture: two 10 Gbps links with 4 Gbps background reservations on
backup. Demand is 7 Gbps. Before maintenance maximum capacity is 16 Gbps.
During primary maintenance (minutes 30–60), backup has 6 Gbps available
and the modeled shortfall is 1 Gbps for 30 minutes. Connectivity engine
reports SAFE_IN_MODEL because the backup route stays open. CapacityGuard
reports RISK_IN_MODELED_WORLDS. No production measurements are claimed.

15 additional tests, including 80 deterministic randomized cases checked
against a brute-force minimum-cut oracle and flow conservation.
