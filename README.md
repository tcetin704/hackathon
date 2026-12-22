# CutRoute

Two original ideas — CutWitness (detect the hidden break) and RouteGuard (verify an alternative route) — became one product: **CutRoute**. Existing technical identifiers and historical evidence retain their original names for compatibility.

Evidence-driven network maintenance planning for Atlassian Codegeist 2026.

CutRoute is a working Forge demonstration prototype for pre-maintenance risk assessment. It identifies overlapping maintenance jobs, shared physical failure risks, modeled outages and capacity shortfalls, and compares rescheduling with evidence verification.

## Capabilities in the final integration baseline

- V1–V8: minimum outage witnesses, graph topology, evidence and cost decisions, schedule optimization, inventory drift, capacity and graph scoping.
- V9–V12: visual what-if maintenance planning, manually imported NetBox snapshots, modeled fault and SLA-impact scenarios.
- Atlassian: Jira maintenance records, user-confirmed updates/comments/links, JSM evidence requests, Confluence risk reports, Assets, Rovo, Forge KVS, Async Events, Teamwork Graph and read-only MCP tools.

The production core demo has been installed on a separate Jira Cloud site and exercised with synthetic maintenance data. The portable Jira setup creates three explicitly authorized synthetic issues using issue properties instead of requiring custom fields. See the [acceptance record](docs/submission/FINAL-ACCEPTANCE.md) for the distinction between verified core tests, sandbox integration tests, and remaining checks.

## Try CutRoute

- [Devpost project — official Forge installation link and judge instructions](https://devpost.com/software/cutroute-prevent-network-outages)
- [Demo video](https://www.youtube.com/watch?v=TOpA2JyMkgg)
- [Judge installation guide](docs/submission/INSTALL.md)
- [Three-minute quickstart](forge-app/JUDGE_QUICKSTART.md)

Choose your own Jira Cloud test site (you must be a site administrator). Open any work item, launch CutRoute and start Quick Demo. No CLI, NetBox account, custom fields or file import is required for the core demo.

## Documentation

- [Project and ownership](docs/PROJECT.md)
- [Analysis contract v1](docs/CONTRACT.md)
- [Demo deployment and portability](docs/DEMO-DEPLOYMENT.md)
- [Historical development handover](docs/HANDOVER.md)
- [Advanced UI](docs/ADVANCED_UI.md)
- [Network planning](docs/NETWORK_PLANNING.md)
- [NetBox lab](docs/NETBOX_LAB.md)
- [Privacy notice](PRIVACY.md)
- [Historical site portability development](docs/SITE-PORTABILITY.md)
- [Tasks](docs/TASKS.md)

## Limitations

Use synthetic/sanitized data in an authorized sandbox. Production supports the local demo, explicitly authorized creation of three synthetic demo issues, and configured read-only analysis. Optional JSM, Confluence and Assets require their corresponding product access and validated site-specific mappings. Existing-issue mutations and external report/request writes are demonstrated only in separately authorized development sandboxes. NetBox import is a local JSON snapshot, not automatic live synchronization. SAFE_IN_MODEL is not live network assurance or maintenance approval. Historical documents preserve prior development stages; the current [installation guide](docs/submission/INSTALL.md) and [acceptance record](docs/submission/FINAL-ACCEPTANCE.md) supersede their release-status statements.
