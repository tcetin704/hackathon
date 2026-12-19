# CutWitness + RouteGuard engine v1.0.0

Pure TypeScript analysis engine. The public API is:

```ts
import { analyzeMaintenance, AnalysisError } from './engine/index';
import type { AnalyzeInput, AnalyzeResponse } from './shared/types';
```

`analyzeMaintenance(input)` returns the shared `AnalyzeResult`; invalid input
throws `AnalysisError` with a stable `code` (INVALID_INPUT or LIMIT_EXCEEDED).
The Forge resolver owner wraps the result as `{ ok: true, result }` and converts
known AnalysisError instances to `{ ok: false, error: {code, message} }`. Unexpected
errors should be logged carefully and returned as sanitized INTEGRATION_ERROR.

Run standalone tests from the repository root using Node.js 24:

```powershell
node --test forge-app/src/engine/tests/engine.test.mjs
```

No Node dependencies, Forge registration, npm install, or package.json changes
are necessary for these tests. The implementation uses a sweep-line event
partition, resource-to-path BigInt masks and bounded exact subset enumeration.
The masks remain internal; results are JSON serializable.

Limits: 24 hours, 24 jobs, 8 concurrent changes, 8 explicit scenarios, 64 paths
per scenario, 128 resources per path/job and 128 evidence records. The last three
are additional defensive input limits. Inputs exceeding these limits are not
silently approximated. Candidate shifts that exceed the concurrent-job bound are
excluded.

The engine assumes its scenario and evidence hypotheses have been supplied by
the caller. It does not discover a live network, infer true probabilities, or
automatically approve maintenance. It does not optimize for capacity, network
convergence, multiple simultaneous moves or financial loss. `coverageComplete`
must be justified by the caller; a safe result means safe only in that model.

Question selection prioritizes changes in outage presence, then risk status,
then differences in feasible shift. Ties prefer lower known verification cost,
then stable evidence ID. The question must partition the currently enumerated
scenarios; without exhaustive model coverage its answer is still not a
production safety guarantee.

Print the current shared fixture's actual JSON response:

```powershell
node forge-app/src/engine/demo.mjs
```

Optional strict TypeScript check (if TypeScript is not installed locally, npm
may download it; this does not change Forge's package.json):

```powershell
npm.cmd exec --yes --package=typescript -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts
```

Use a Forge TypeScript target of ES2020 or later for BigInt operations.
