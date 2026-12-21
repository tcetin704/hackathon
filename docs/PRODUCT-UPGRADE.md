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
