# Multi-change schedule optimization (v4 extension)

The base analysis suggests a positive shift for a single maintenance item.
This optional extension searches changes to up to two items when one move is
not enough or when two small moves reduce total delay.

```ts
import { optimizeMaintenanceSchedule } from './engine/scheduler';
import { analyzeMaintenance } from './engine/index';

const report = optimizeMaintenanceSchedule(input, analyzeMaintenance, {
  maxMovedJobs: 2,
  maxCandidates: 3000,
  objective: 'MIN_TOTAL_DELAY',
});
```

- MIN_TOTAL_DELAY: minimize the sum of positive delays, then the number of
  moved items, then deterministic job-ID ordering.
- MIN_MOVED_JOBS: minimize moved items first, then total delay and stable IDs.
- The first feasible candidate in that objective order is optimal only
  within the declared bounded search space and supplied modeled scenarios.
- Every proposal reruns the original risk engine for the full maintenance
  schedule across all given topology worlds; no separate risk algorithm.
- Candidate moves obey each job's step grid, maximum delay and horizon.
  Candidates exceeding the original concurrency limit are rejected.
- Search budget default 3000 candidates, hard cap 10000; if reached before
  a feasible plan, SEARCH_LIMIT_REACHED does not claim no solution.
- Scope: at most two postponed jobs; no early starts, duration changes,
  global capacity/monetary optimization or live network approval.
- Incomplete model stays insufficient evidence even when a conditional
  candidate has zero modeled outages.
- Costs are illustrative and summed only when all move costs are known.
- No mutation of input, no changes to the existing AnalyzeResponse or
  automatic Jira scheduling. Expose via a separate optional resolver;
  keep the core UI integration working first. ScheduleError has
  INVALID_INPUT; handle the existing AnalysisError separately.

## Synthetic demo

`fixtures/multi-shift-input.json` has one service, two routes, and two
separate ten-minute outages. A single change cannot remove both outages.
The optimizer delays A1 and A2 by ten minutes each, totaling 20 minutes
of postponement. A recheck of the complete model returns zero outage.

From repo root:

```powershell
node forge-app/src/engine/scheduler-demo.mjs
node --test forge-app/src/engine/tests/*.test.mjs
npm.cmd exec --yes --package=typescript -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts forge-app/src/engine/graph.ts forge-app/src/engine/decision.ts forge-app/src/engine/scheduler.ts
```

The tests also compare two objectives against an independent minute-by-minute
brute-force oracle on 120 small deterministic plans (240 objective comparisons).
