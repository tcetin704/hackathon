# Interactive planner and jury experience

## 60-second path
Open Quick Demo, or choose a ready-to-run custom planner case directly:
- Shared duct: 5 devices, 6 links, 3 jobs. Shared physical group is explicitly assumed. Current modeled outage 30 min; a verified shift reduces it to zero.
- High traffic: the same topology at 15,000 Mbps exposes connectivity and bandwidth risks. No feasible plan within the bounded search.
- Tight window: latest finish at minute 105; no feasible plan within the bounded search.

The custom network is editable and independent of the original guided demo (which models two uncertain physical scenarios). Browser-local only. Name devices, choose endpoints, set per-link capacity and physical group, add maintenance to a device/link/group, drag the original schedule bars, and inspect the timeline. Removing a device or link also removes now-unmapped maintenance. In the proposed view edits are disabled on bars; editing elsewhere invalidates the proposal. Search up to two shifted jobs, 600 candidates; verified results are checked again. No actual network safety or approval.

Limits: 32 nodes, 96 links, 24 jobs, 8 concurrent jobs, 24h horizon. Single service, fixed demand, bidirectional links. No telemetry, convergence simulation, persistence, or synchronization. Existing NetBox/SLA comparator remains available.

## Three-minute demo outline (record after the deployed UI is checked)
- 0:00–0:40 Guided Quick Demo: explain maintenance overlap and shared-route hypothesis; show 60 → 0 modeled worst case and +75-minute shift.
- 0:40–1:15 Open editable planner, use high-traffic and tight-window presets, drag a job, inspect bottleneck and minimum outage evidence.
- 1:15–2:15 Open configured Jira actions (fresh saved Jira analysis, independent of local custom simulation). Review a JSM verification request, confirm in sandbox, then prepare another fresh action for Confluence report. Do not imply the local planner's plan has been applied. Show registered Teamwork Graph identities and read-only Rovo/MCP answer if already available.
- 2:15–3:00 Show validation (7,722 historical synthetic schedule/demand cases, 41,580 matching capacity checks, 109 independently verified proposals) and the data flow. Aggregate modeled risk 22,770 → 20,085 service-minutes, not actual avoided downtime. Show limits.

## First-page positioning
CutWitness is preventive maintenance decision support: it detects physical-risk overlap and bandwidth limits before work begins, explains why maintenance should move, and coordinates evidence requests and reports inside Atlassian. Contrast with incident documentation/enrichment, not an unverified claim about a named competitor.

## Local validation
`node forge-app/scripts/custom-planner-regression.mjs`
`node forge-app/scripts/judge-experience-regression.mjs`
`node forge-app/scripts/digital-twin-regression.mjs`

## Illustrative cost (custom planner only)
USD default: 4 staff × USD 75/hour assumed loaded labor cost = USD 5/min of incremental paid waiting. 30-minute shift = USD 150. The rate is editable per job, including zero. U.S. BLS May 2025 median network/system administrator wage is USD 47.66/hour; general private-industry compensation figures for September 2026 are USD 47.39 total per USD 33.17 wage (not occupation-specific). The USD 75/hour rate is a rounded illustrative planning input, not a published occupation-specific loaded rate, real customer contract, downtime cost, or observed saving. 
- https://www.bls.gov/ooh/computer-and-information-technology/network-and-computer-systems-administrators.htm
- https://www.bls.gov/charts/employer-costs-for-employee-compensation/costs-per-hour.htm
All new monetary examples are USD. Quick Demo uses a separate USD 10/min scenario assumption; custom planner uses USD 5/min. Synthetic Jira numeric cost fields are interpreted as USD/min for fresh analyses; review/re-enter legacy example rates before use. Earlier Jira/Confluence records are not rewritten and legacy history amounts without recorded currency are omitted. No FX conversion is performed.

## Modeled economic exposure (custom planner)
The editable outage rate defaults to USD 5,000/min as a hypothetical critical-service example, not an industry average or an estimate for a named operator. Current and proposed full-outage minutes are multiplied by that rate; gross difference minus additional delay cost is the potential net modeled benefit. The 30 → 0-minute example shows USD 150,000 current exposure, USD 0 proposed exposure, USD 150 extra waiting cost, USD 149,850 modeled net benefit. No benefit is displayed without a verified plan; a negative benefit is possible. Capacity shortfalls, outage probabilities, recovery effects, actual contractual penalties and actual ROI are not monetized here.
Industry context: Uptime Institute Global Data Center Survey 2025, Fig. 11 (n=94), 37% USD 100k–1m, 20% over USD 1m; reported total incident costs, not a per-minute rate. https://datacenter.uptimeinstitute.com/rs/711-RIA-145/images/2025.Annual.Survey.Report.pdf?version=0#page=19

## Readability
Network replay uses a left-to-right layered graph with explicit source/destination and shared physical group tags. Dense arbitrary graphs may still contain crossing links; the graph scrolls instead of shrinking labels indefinitely. Timeline labels wrap and show a time scale; device/link/job editors are collapsible and adding an item opens its section. The NetBox/SLA screen uses friendly resource labels and three one-click comparison cases (overlap, high demand, unexpected cable fault), with optional file import and contract-credit details. The SLA credit calculator is an illustrative USD model, separate from outage exposure.


## Final jury experience
- Quick Demo tests independent and shared-physical-route hypotheses, with maximum full-outage duration 60 → 0 minutes and USD 750 modeled delay. At an editable hypothetical USD 5,000/min rate this is USD 299,250 net modeled benefit. Not measured savings. The custom planner explicitly assumes a fixed shared duct, USD 5/min waiting, and 30 → 0 minutes; not the same model.
- Expanded planner opens an isolated local editor using Forge Modal (max). It creates a separate sample session: edits in the original panel remain there, and neither local topology nor local financial inputs are sent to Jira. Verify actual modal sizing after deployment.
- Prepared Jira action plan now exposes a fresh server-side risk summary, evidence question, proposed delay and currency. JSM and Confluence actions appear first, with session receipts after successful responses. Each write still needs a fresh plan, permissions, and explicit confirmation. The Rovo prompt is provided as an example to ask in the agent, not a simulated live invocation. Teamwork Graph has a direct section shortcut.
- Currency in new demo fixtures, SLA labels, advanced cost profile, backend comments/reports/verification text, and agent results is USD. No historic exchange-rate conversion.
- Run `node forge-app/scripts/final-jury-regression.mjs` in addition to existing regression suites; deploy and verify expanded planner, EN/TR, live decision flow and clean-site installation separately.
