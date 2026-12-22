# CutRoute

Two original ideas — CutWitness (detect the hidden break) and RouteGuard (verify an alternative route) — became one product: **CutRoute**. Existing technical identifiers and historical evidence retain their original names for compatibility.

Evidence-driven network maintenance planning for Atlassian Codegeist 2026.

CutRoute is a working Forge demonstration prototype for pre-maintenance risk assessment. It identifies overlapping maintenance jobs, shared physical failure risks, modeled outages and capacity shortfalls, and compares rescheduling with evidence verification.

## Capabilities in the final integration baseline

- V1–V8: minimum outage witnesses, graph topology, evidence and cost decisions, schedule optimization, inventory drift, capacity and graph scoping.
- V9–V12: visual what-if maintenance planning, manually imported NetBox snapshots, modeled fault and SLA-impact scenarios.
- Atlassian: Jira maintenance records, user-confirmed updates/comments/links, JSM evidence requests, Confluence risk reports, Assets, Rovo, Forge KVS, Async Events, Teamwork Graph and read-only MCP tools.

The preserved final integration baseline has passed automated and live demo checks. See the deployment and handover guides for precise release status and test limitations.

## Documentation

- [Project and ownership](docs/PROJECT.md)
- [Analysis contract v1](docs/CONTRACT.md)
- [Demo deployment and portability](docs/DEMO-DEPLOYMENT.md)
- [Development handover](docs/HANDOVER.md)
- [Advanced UI](docs/ADVANCED_UI.md)
- [Network planning](docs/NETWORK_PLANNING.md)
- [NetBox lab](docs/NETBOX_LAB.md)
- [Privacy notice](PRIVACY.md)
- [Site portability development](docs/SITE-PORTABILITY.md)
- [Tasks](docs/TASKS.md)

## Limitations

Use synthetic/sanitized data in an authorized sandbox. The current release has fixed site-specific bindings and requires independent installation validation. The NetBox lab tests a real REST endpoint using synthetic records; the app currently imports a local JSON export, not automatic live synchronization. SAFE_IN_MODEL is not live network assurance or maintenance approval. The site-portability branch implements a validated saved binding draft, configured previews, restricted sandbox action trials, history, risk audit and Graph/Rovo/MCP routing. Legacy integrations are limited to the original unconfigured demo host. The branch has not been deployed or validated in an independent live installation.

