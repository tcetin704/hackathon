# Advanced network analysis (V5–V8)

Read-only synthetic evidence demo in the Jira panel. The server uses checked-in
NetBox-shaped records and cost/capacity fixtures. No live inventory acquisition,
customer telemetry, external network action, or maintenance approval is performed.
The UI can choose one of three scenarios, an inventory size (5/100/500/1000) and
integer demand (1–100000 Mbps). All inputs are bounded server-side.

- Unified: import the synthetic NetBox records, assess freshness, prune irrelevant
  service graph, analyze connectivity, evaluate evidence costs, check capacity
  and run multi-job scheduling. Recheck the proposed schedule for connectivity
  AND capacity. The optimizer itself is connectivity-only.
- Reachable but overloaded: demonstrate 7 Gbps demand on a 6 Gbps backup.
- Stale physical evidence: display insufficient evidence and no verified proposal.
- Larger inventories contain a synthetic irrelevant spur. The resolver returns a
  compact scoped graph and actual single-call compute time, not a production SLA.

The diagram flags whether a link is on a surviving route for the chosen time slice
and modeled world. A red link need not itself be physically failed. Max-flow
allocations are examples, not observed traffic. Cost comparisons are conditional
and illustrative. No answer probabilities are estimated.

Local reproduction (Node 24):
```
node --test forge-app/src/engine/tests/*.test.mjs
```
Build the existing Custom UI and deploy in the shared Forge sandbox to verify
the resolver bridge and UI. Run each scenario, adjust demand from 7000 to 15000
and verify the proposed plan fails capacity recheck, select a world/time slice,
and test 1000 nodes. Validate that existing Jira write flows are unaffected.

Merge coordination: advanced-engine.mjs, advanced-resolver.js, AdvancedAnalysis.jsx,
AdvancedAnalysis.css and advanced-integration.test.mjs are isolated. The only
shared code changes are a new resolver import/registration in src/index.js and
a new component import/render in App.jsx. Keep teammate's new changes when merging.
