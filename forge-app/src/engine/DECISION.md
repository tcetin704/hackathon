# Verification decision explanation (v3 extension)

The core v1 analysis finds a risk, one delay that is feasible across the supplied
worlds, and a decision-changing evidence question. This extension recomputes
the core analysis under each possible answer and compares verification-plus-delay
costs against immediate delay. No existing data contract field changes.

## Resolver integration (optional)

```ts
import { analyzeMaintenance } from './engine/index';
import { evaluateVerificationDecision } from './engine/decision';

// input: AnalyzeInput validated using the same trusted source data as v1
const report = evaluateVerificationDecision(input, analyzeMaintenance);
```

Return this report from a separate read-only resolver or as an additional field
in a deliberately agreed extension. Do not alter the existing AnalyzeResponse
or make the v1 interface dependent on this optional module. The backend supplies
the real analyzer function, not a frontend mock. No task creation, evidence
mutation, or live maintenance approval occurs.

## Demo

Run from the repo root:

```powershell
node forge-app/src/engine/decision-demo.mjs
node --test forge-app/src/engine/tests/engine.test.mjs forge-app/src/engine/tests/graph.test.mjs forge-app/src/engine/tests/decision.test.mjs
npm.cmd exec --yes --package=typescript -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts forge-app/src/engine/graph.ts forge-app/src/engine/decision.ts
```

The synthetic demo yields:
| Decision | Verification | Delay | Total modeled cost |
|---|---:|---:|---:|
| Delay J102 immediately | 0 TRY | 750 TRY | 750 TRY |
| Verification: segments shared | 250 TRY | 750 TRY | 1000 TRY |
| Verification: independent | 250 TRY | 150 TRY | 400 TRY |

Best-case modeled savings: 350 TRY. Worst-case additional expense: 250 TRY.
The example uses illustrative costs, not measured prices.

For the optional break-even sensitivity calculation, if and only if the two
modeled answers are exhaustive and all stated costs suffice, with an independently
justified probability p for the cheaper answer, verification has lower expected
modeled cost when p > 5/12 (about 41.7%). This is a mathematical threshold, NOT a
measured or predicted probability. Without supported probability input, do not
claim verification is financially preferable overall.

Incomplete topology, absent costs or infeasible plans produce UNDETERMINED
where no complete comparison is possible. The engine's objective is minimum
feasible single-job delay, not minimum monetary cost. No wider outage losses,
verification duration or other operational costs are included unless supplied
via existing cost inputs. Do not interpret conditional results as approvals.
