# V8 — exact service graph scope and performance tests

## What this solves

InventorySync accepts up to 5,000 nodes and 10,000 links for ingestion/diff,
but the V2 graph builder accepts at most 32 nodes and 96 links per modeled
service. ScopeServiceGraph derives a safe graph corridor from a service's
declared source and target. It removes only elements that cannot occur on
a simple route under any explicitly modeled alternative. This makes
large inventory collections practical when the relevant service scope
is small. No arbitrary node trimming, shortest-path substitution,
path approximation or completeness claim.

The algorithm:
1. Validate full graph node/link identities, endpoints, resources, evidence
   references and hypothesis overrides before any pruning.
2. Keep the intersection of nodes reachable from source and nodes that can
   reach target in the base directed graph. All V2 alternatives only remove
   links or change resources, so each possible simple route is in this
   corridor.
3. Iteratively discard nonterminal nodes with at most one distinct undirected
   neighbor and their incident links. Such a node cannot be on a simple
   source-to-target route, even with two parallel physical links. This
   step removes large attached spurs in linear time in graph size.
4. Preserve IDs, retained resource dependencies, input evidence, maintenance
   jobs, and every hypothesis/world identity. Remove override entries only
   for graph elements that have been pruned. Preserve incomplete coverage;
   downgrade if maintenance resources are unknown in the full model.

Corridor + leaf pruning is a conservative reduction, not a guarantee of the
smallest possible graph. Relevant cycles or large service cores can remain.
Divergent overrides across independent hypotheses are conservatively rejected
even if a historical inactive branch would avoid the conflict. The downstream
V2 builder still performs full validation, world expansion, path enumeration
and explicit limits.

## Backend integration

```ts
import { prepareInventoryAnalysis } from './engine/inventory';
import { scopeServiceGraph } from './engine/scope';
import { buildGraphAnalysisInput } from './engine/graph';
import { analyzeMaintenance } from './engine/index';

const { graph, assessment } = prepareInventoryAnalysis(snapshot, plan, policy);
const scoped = scopeServiceGraph(graph);
if (!scoped.report.fitsGraphSizeLimits) {
  // Return a LIMIT_EXCEEDED response. Never silently truncate the graph.
  throw new Error('Service graph is too large for the current engine.');
}
const input = buildGraphAnalysisInput(scoped.graph);
const result = analyzeMaintenance(input);
```

The above is a resolver integration example; use typed LIMIT_EXCEEDED in the
actual resolver. Handle ScopeError, GraphBuildError, InventoryError and
AnalysisError according to existing conventions. Return scope counts and
original assessment separately; do not alter the existing AnalyzeResponse.
Read-only scope report includes removedNodeIds/removedLinkIds; authorize
access to the full inventory and any returned identifiers.

Scope reports only whether node/link counts fit. Existing limits for
hypothesis worlds, path count, traversal steps, jobs, time horizon and
concurrency remain. Never set coverage true merely because the size fits.
An already disconnected base graph or a disconnected alternative is still
rejected under existing V2 constraints.

For V6 CapacityGuard, use the scoped graph and a profile for its retained
link IDs, derived from a validated full profile tied to the same immutable
snapshot. Validate full profile records first; do not quietly discard bad
records. Maintenance jobs outside the reduced corridor remain present.
V6 conservatively flags jobs whose resources do not occur in any scoped
service route; further authoritative mapping is needed before a safe
capacity statement. Continue to require the V6 capacity check for schedule
suggestions. V7 profiles remain bound to the full, immutable plan version.

No automatic rescheduling or real change approval is added by V8. The original
inventory snapshot remains the source for drift checking and reassessment.

## Tests and reproducible benchmark

```powershell
node --test forge-app/src/engine/tests/scope.test.mjs

node forge-app/src/engine/scope-benchmark.mjs 15
```

The benchmark accepts 1–100 iterations (default 15), performs 2 warmups per
case and prints JSON with machine metadata, min, median, p95, max and sampled
memory. Test fixtures are deterministic and do not require network access.

13 new runtime tests (121 total), including 100 small randomized graph
comparisons against unpruned V2 results. The 5,000-node synthetic case creates
an irrelevant bidirectional spur attached to a 5-node service core and runs
V5 ingestion/assessment, V8 scoping, V2 world generation and V1 analysis.
It retains 5 nodes and 6 links, reproducing the 60/15-minute conditional
outages and the 75-minute robust delay.

A sample actual measurement is in fixtures/scope-benchmark-sample.json.
Linux x64, Node 24.24.0, AMD EPYC 9V74, 15 iterations and 2 warmups:

| Case | Median ms | p95 ms |
|---|---:|---:|
| V1/V2 reference graph | 0.906 | 2.180 |
| V1 8 worlds, 64 paths/world, 24 jobs | 2.151 | 13.667 |
| V4 bounded scheduler (32 candidates in fixture) | 0.810 | 1.622 |
| V6 capacity | 0.102 | 0.189 |
| V7 evidence cost | 0.262 | 0.521 |
| V5/V8/V2/V1 full 5,000-node synthetic case | 79.753 | 217.775 |

Max sampled process RSS for the 5,000-node case in this run was 282.395 MiB.
This is the entire Node process RSS sampled before/after calls; it is not
per-operation peak memory or an isolated allocation measure. Measured heap
deltas depend on garbage collection; repeated benchmark environments will
differ. p95 on 15 samples is the nearest-rank sample, not a statistically
strong latency guarantee.

These measurements are not a Forge runtime benchmark, worst-case complexity
proof or production SLA. The 5,000-node graph has intentionally removable
spurs; a large fully relevant service graph still hits explicit limits. The
8-world structural fixture uses repeating synthetic resources, not an
adversarial worst case. Run in the actual Forge development environment
with representative authorized data and measure runtime/memory separately.
For higher-load jobs, use the agreed async processing, store job status and
results, enforce authorization and version checks, and handle retries/timeouts.
No live deployment, remote compute, async consumer or production performance
validation was performed by this package.
