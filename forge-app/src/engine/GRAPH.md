# Graph-to-scenario adapter (optional engine extension)

The core v1 engine consumes explicit route lists. This independent module
builds those lists from a supplied graph and expands explicitly defined
physical hypotheses based on evidence status. It keeps the shared
`AnalyzeInput` / `AnalyzeResult` contract unchanged.

## Usage

```ts
import { buildGraphAnalysisInput, GraphBuildError } from './engine/graph';
import type { GraphMaintenanceInput } from './engine/graph';
import { analyzeMaintenance, AnalysisError } from './engine/index';

const input = buildGraphAnalysisInput(graphSpec);
const result = analyzeMaintenance(input);
```

The example graph spec is `fixtures/graph-demo-input.json`. It has five nodes,
six bidirectional links and three simple source-to-target paths. One unresolved
route-diversity evidence record specifies two explicit physical alternatives.
The adapter generates both worlds and maps evidence answers to actual world IDs.

Run from the repository root:

```powershell
node forge-app/src/engine/graph-demo.mjs
node --test forge-app/src/engine/tests/engine.test.mjs forge-app/src/engine/tests/graph.test.mjs
npm.cmd exec --yes --package=typescript -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts forge-app/src/engine/graph.ts
```

Expected demo: three paths in each of two worlds; 60 minutes of outage when
the physical segments are shared, 15 when independent; robust shift J102 by
75 minutes; E-001 verification question. All 33 runtime tests must pass.

## Rules and scope

- Node and link IDs are stable. Intrinsic `node:<id>` / `link:<id>` identifiers
  are added to path dependencies, in addition to supplied physical identifiers.
  A shared physical resource can therefore affect several logical paths.
- Directed and bidirectional links, including distinct parallel links, are
  supported. Paths are simple (no repeated node) and deterministic.
- The caller supplies each hypothesis's possible yes/no physical changes.
  The adapter constructs the finite Cartesian product of unresolved hypotheses.
  A current VERIFIED evidence record plus an explicit resolvedAnswer selects
  one branch. A stale historical answer does not eliminate alternatives.
- An unmodeled unresolved evidence record sets coverageComplete=false, even
  if the caller declared complete coverage. Assumed hypothesis completeness
  is not evidence of actual network inventory completeness.
- Bounds: 32 nodes, 96 links, 8 possible worlds, 64 paths per world and 100,000
  traversal steps per world. Larger or conflicting models are rejected explicitly;
  paths are not silently truncated. Additional resource/ID bounds are defensive.
- The v1 contract cannot encode a topology with no baseline route. This adapter
  rejects such a world and asks the caller to assess the already disconnected
  service separately. It never treats an empty route list as safe.
- This is not topology discovery, machine learning, physical carrier auditing,
  capacity analysis or production validation. It derives routes from the input
  graph and combines supplied alternatives without inventing evidence.

Zeynep can continue using the original shared fixture and main resolver without
changing any existing field. Graph input is an additional optional workflow;
integration must map GraphBuildError/AnalysisError to the existing error
envelope and preserve all permission, evidence-version and user-confirmation rules.
