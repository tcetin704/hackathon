# InventorySync v5 — inventory ingestion, freshness and drift

Independent extension. Existing v1-v4 modules and shared types are unchanged.
This layer consumes a bounded, explicit service inventory. It is not a network
discovery system, a source of truth, or evidence of production safety.

## Public API

```ts
import { importInventoryJson, importInventoryCsv, importNetBoxRecords,
  assessInventory, compareInventorySnapshots, prepareInventoryAnalysis,
  InventoryError } from './engine/inventory';
import { buildGraphAnalysisInput } from './engine/graph';
import { analyzeMaintenance } from './engine/index';

const { snapshot, warnings } = importNetBoxRecords(records, metadata);
const { graph, assessment } = prepareInventoryAnalysis(snapshot, plan, policy);
const result = analyzeMaintenance(buildGraphAnalysisInput(graph));
// Return snapshot identity, assessment, import warnings and result separately.
```

Type contracts reside in inventory.ts. Input types:
- InventoryMetadata: snapshotId, scopeId (= maintenance serviceId), capturedAt
  (ISO 8601 offset/Z), sourceComplete, coverageAttested.
- InventorySnapshot: metadata + source (JSON/CSV/NETBOX), nodes, links.
- Nodes use GraphNode; links use GraphLink plus lastChangedAt and
  physicalVerifiedAt (explicit timestamp or null).
- InventoryMaintenancePlan: ordinary GraphMaintenanceInput without nodes/links,
  plus inventorySnapshotId. Its hypotheses and evidence MUST be reviewed and
  bound to that exact snapshot by the server. Missing snapshot identity or wrong
  service scope is rejected; a version mismatch returns STALE_INPUT.
- InventoryPolicy: asOf, maxSnapshotAgeMin and maxPhysicalAgeMin. Explicit
  policy values; not hardcoded claims about telecom practice.

Use separate read-only resolver endpoints / response envelopes. Do not change
AnalyzeResponse or overwrite the existing v1-v4 integrations. Map InventoryError
code to the existing shared error envelope as appropriate. GraphBuildError and
AnalysisError still have to be handled.

## JSON and CSV

JSON is the exact snapshot object, e.g.:
```json
{
  "snapshotId": "svc-1-revision-1", "scopeId": "SVC-001",
  "capturedAt": "2026-12-19T12:00:00Z",
  "sourceComplete": true, "coverageAttested": true, "source": "JSON",
  "nodes": [{"id":"A","name":"Edge"},{"id":"B","name":"Core"}],
  "links": [{"id":"L1","from":"A","to":"B","direction":"BIDIRECTIONAL",
    "resourceIds":["duct-01"],"lastChangedAt":"2026-12-19T09:00:00Z",
    "physicalVerifiedAt":"2026-12-19T10:00:00Z"}]
}
```

CSV uses a fixed header, comma-delimited columns, RFC-style quoted fields
(including doubled quotes), optional UTF-8 BOM and CRLF/LF. Semicolon-delimited
resource IDs in one cell; with resource IDs containing a semicolon use JSON.
Use empty columns for fields not applicable; empty link timestamps mean unknown.

```csv
kind,id,name,from,to,direction,resourceIds,lastChangedAt,physicalVerifiedAt
node,A,Edge,,,,,,
node,B,Core,,,,,,
link,L1,,A,B,BIDIRECTIONAL,duct-01,2026-12-19T09:00:00Z,2026-12-19T10:00:00Z
```

Call importInventoryCsv(csvText, metadata). The server determines trustworthy
metadata; neither a JSON upload nor CSV metadata can self-certify completeness
or provenance. Unreviewed uploads must be marked incomplete/unattested by the
trusted caller, not treated as safe merely because they declare true.

## NetBox (transport belongs to the Forge integration owner)

The mapper consumes the collected arrays of REST list records from
/api/dcim/devices/, /api/dcim/interfaces/, /api/dcim/cables/.
Fetch every scoped page using the approved configured HTTPS host and read-only
credentials. Reject unapproved redirects/hosts, failed or partial fetches;
do not send API tokens to frontend, logs or this pure mapper. Mark
sourceComplete=false unless collection is confirmed complete and consistent.
The mapper does not perform outbound HTTP or handle authentication/permissions.
Use the actual server's OpenAPI schema and test against its NetBox version
before claiming live integration. The demo payload is synthetic.

Supported subset: active named devices, enabled interfaces belonging to them,
connected direct cables (legacy fixture alias: active) with exactly one dcim.interface termination per side.
The cable uses a_terminations/b_terminations with object_type and object_id.
IDs map to nb-device-N and nb-cable-N. A cable is bidirectional in this model;
this does not establish logical routing or traffic capacity.

Optional **project-defined** NetBox custom fields on cables:
- routeguard_srlg_ids: array of explicit physical-dependency IDs (nonempty)
- routeguard_physical_verified_at: ISO timestamp of independently verified data

These are NOT native NetBox fields. Configure a mapping from existing trusted
operator records. The cable last_updated timestamp is used conservatively as
lastChangedAt (any record edit may invalidate an attestation). Missing or invalid
physical fields produce PHYSICAL_DATA_MISSING, not fabricated diverse paths.
Patch panels, circuit termination, breakout/multi-termination, inactive/unknown
devices or cables, and unresolved endpoints are not supported by this adapter:
affected records are skipped with UNSUPPORTED_RECORD and sourceComplete=false.
An enterprise adapter must trace such paths, not infer a direct cable.

## Freshness, drift and safety

assessInventory returns a typed list of findings:
EMPTY_TOPOLOGY, SOURCE_INCOMPLETE, COVERAGE_UNATTESTED, SNAPSHOT_STALE,
PHYSICAL_MISSING, PHYSICAL_STALE. prepareInventoryAnalysis also marks
UNMAPPED_JOB_RESOURCE for a maintenance resource absent from all listed graph
resources and hypothesis alternatives. The effective graph coverage is false
when any finding exists, even if the plan originally asserted complete coverage.
Existing graph validation and evidence/coverage logic still apply afterwards.
The assessment's coverageComplete is a necessary inventory check, not proof
that the whole graph/engine input is complete. Do not display it as approval.

compareInventorySnapshots returns deterministic added, removed and changed node/
link IDs (topology semantics; node labels do not count as topology change),
topologyChanged and requiresReanalysis. New version means reanalyze even if
topology is unchanged, since evidence and freshness may change. Reusing the same
snapshot ID for different canonical snapshot contents is rejected. Keep versions
immutable, persist the full snapshot server-side, invalidate previous analyses
and review stale hypotheses when a new version is activated. Also recheck
freshness/authorized source versions before applying any recommendation, even
without a version change. Revalidate permissions, not just stored results.

Limits for inventory ingestion/diff: 5000 nodes, 10000 links, 50000 interfaces,
4 million input text characters; each element has at most 128 resources.
These bounds are NOT a performance benchmark. The downstream graph engine
still accepts at most 32 nodes, 96 links and its existing scenario/path limits.
Oversized service models fail explicitly; no automatic pruning or topology
completeness claim. Scale-out and service-scoped subgraph extraction with
coverage validation are future work (v8).

## Local verification

From the repository root in PowerShell:

```powershell
node --test forge-app/src/engine/tests/engine.test.mjs forge-app/src/engine/tests/graph.test.mjs forge-app/src/engine/tests/decision.test.mjs forge-app/src/engine/tests/scheduler.test.mjs forge-app/src/engine/tests/inventory.test.mjs
node forge-app/src/engine/inventory-demo.mjs
npm.cmd exec --yes --package=typescript@5.9.3 -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts forge-app/src/engine/graph.ts forge-app/src/engine/decision.ts forge-app/src/engine/scheduler.ts forge-app/src/engine/inventory.ts
```

Synthetic NetBox fixture: 5 devices, 6 links, two modeled worlds with 60 and
15 minutes of outage; robust J102 delay 75 minutes; the changed physical duct
on nb-cable-1 triggers topologyChanged and requiresReanalysis. 20 new runtime
tests; 78 total. Forge deploy, actual NetBox requests, source permissions and
live operational validity are not tested by this fixture.

References:
- https://netbox.readthedocs.io/en/stable/integrations/rest-api/
- https://netbox.readthedocs.io/en/feature/models/dcim/cable/
