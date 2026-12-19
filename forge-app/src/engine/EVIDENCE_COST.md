# EvidenceCost v7 — parameterized verification and delay economics

V7 extends the V3 conditional cost comparison by computing verification
method costs from explicit resource components, screening methods for
qualification and available time, and calculating per-job delay rates from
explicit components. No shared contract fields or V1–V6 functions change.

## Backend integration

```ts
import { evaluateEvidenceCosts } from './engine/evidence-cost';
import { analyzeMaintenance, validateInput } from './engine/index';
import { evaluateVerificationDecision } from './engine/decision';

const report = evaluateEvidenceCosts(input, profile, authoritativePlanVersion,
  analyzeMaintenance, evaluateVerificationDecision, validateInput);
```

Use a separate typed read-only resolver. Validate user permissions, authoritative
inventory version and plan/job/evidence revisions server-side. The trusted
backend allocates an immutable planVersion that identifies the exact plan and
associated inventory. Compare the profile's planVersion to that version; a
mismatch is STALE_INPUT. Updating the profile or plan requires reanalysis. The
pure extension itself does not contact Jira or authenticate anyone.
Map EvidenceCostError, AnalysisError and relevant integration errors.

## Profile and arithmetic

CostProfile contains serviceId, planVersion, currency (matching AnalyzeInput),
minorUnitsPerMajor (1, 10, 100 or 1000; TRY uses 100), methods, windows,
and jobDelayRates. Use integer minor currency units for all supplied costs.
Null is unknown. Zero is explicit. Components and calculated totals/rates
are each limited to 1 billion minor units; durations are integer minutes,
bounded to 1 million. Limits fail explicitly. No currency conversion.

For each VerificationMethod:
- methodId, evidenceId, name are stable identifiers and a label.
- qualification ATTESTED means an authorized operator has established the
  method can actually resolve this exact question. UNVERIFIED methods cannot
  be selected. A cheap ping alone does not verify physical fiber diversity.
- elapsedMin is total time to obtain a usable answer, covering queue/travel/
  execution/review as needed.
- staffMinutes is aggregate billable person-minutes (two people for 30 min
  equals 60 person-minutes). hourlyLaborRateMinor is the applicable blended
  hourly labor rate in minor units.
- travelCostMinor, equipmentCostMinor, externalServiceCostMinor are explicit
  one-time costs. No overlap between components.
- serviceImpactMin and serviceImpactRatePerMinMinor are user-supplied modeled
  verification-related service impact assumptions, not probabilities,
  actual loss predictions or the maintenance-delay penalty.

Labor = ceil(staffMinutes * hourlyLaborRateMinor / 60).
Impact = serviceImpactMin * serviceImpactRatePerMinMinor.
Total = labor + travel + equipment + external service + impact.
Integer arithmetic uses BigInt internally, returned values are JSON numbers
within bounds. An explicitly zero multiplication factor produces zero;
otherwise a null factor or any unknown summed component makes total unknown.

For each EvidenceWindow, availableBeforeDecisionMin is the time available to
obtain evidence before the relevant maintenance decision, after applicable
lead time and operational constraints. Calculate from trusted planning data.
Null means unknown. The function does not schedule a verification task by
itself. Only ATTESTED methods with known elapsed time, enough available time,
and known total cost are ELIGIBLE. Among eligible methods for a given question,
choose lowest cost, then shortest elapsed time, then lexicographic method ID.
This is not an inference of evidence reliability or a method that guarantees
truth; actual results need human verification.

For each JobDelayRate, provide coordinationPerMinMinor, standbyPerMinMinor
and contractualDelayPerMinMinor (all costs attributable to postponement,
not concurrent service-impact costs). Sum them; unknown stays unknown.
Convert the verification totals and linear per-minute delay rates to major
currency units when passing to the existing decision engine. V3 uses
floating-point major-unit arithmetic; do not treat it as a settlement ledger.

## Result

The report includes every method's component costs, total, qualification/time/
cost eligibility, selected cheapest methods per evidence and calculated job
delay rates. The V3 decision report is nested unchanged. It includes the
selected decision-changing question, immediate robust single-delay plan,
conditional yes/no plans, best/worst savings and a sensitivity threshold
when available. Alternative eligible methods for this question include
conditional totals using the same V3 connectivity plans. Missing/new cost
profiles do not silently reuse legacy verification or delay estimates.
No probabilities are estimated. Costs in the fixture are illustrative.

The choice of question is the existing V1 decision-impact ranking (cost only
breaks equally impactful questions). This is not a global information-gain
or stochastic optimization. V3 chooses minimum feasible single-job delay,
not monetary-optimal schedules, and does not account for capacity. Recheck
each proposed plan using V6 CapacityGuard and current operational rules before
any maintenance recommendation can be considered for authorized human approval.
A method finishing before the decision window is assumed not to cause any
extra maintenance delay. Other outcomes/durations/losses must be explicitly
modeled; no claim of exhaustive real customer loss.

## Synthetic example

- Remote method: 30 person-minutes at 300 TRY/hour = 150 TRY labor,
  50 TRY equipment, 50 TRY external service, 0 travel and 0 verification
  service impact. Total 250 TRY.
- Field method: 180 person-minutes at 300 TRY/hour = 900 TRY labor,
  200 TRY travel, 50 TRY equipment, 50 TRY external service = 1200 TRY.
- Job delay: 4 TRY/min coordination + 6 TRY/min standby = 10 TRY/min.
- Both methods complete within the assumed 240-minute window.
- Existing engine immediate delay plan: 750 TRY.
- Remote verify then delay: 1000 TRY if shared / 400 TRY if independent.
  Illustrative best saving 350 TRY, worst extra cost 250 TRY. Sensitivity
  threshold about 41.7% for independent answer under V3 assumptions;
  this number is not an estimated probability.

```powershell
node forge-app/src/engine/evidence-cost-demo.mjs
node --test forge-app/src/engine/tests/evidence-cost.test.mjs
```

15 new runtime tests covering component arithmetic, missing values,
deadline/qualification, plan binding, scope, currency, overflow,
determinism, and unchanged V3 conditional economics. Actual operational costs
and live field verification have not been validated.
