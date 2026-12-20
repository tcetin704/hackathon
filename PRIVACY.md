# CutWitness + RouteGuard — Demo Privacy Notice

**Last updated:** 20 December 2026

## Scope

CutWitness + RouteGuard is a Codegeist demonstration prototype for maintenance risk analysis. It is intended for synthetic network and maintenance records in a dedicated Atlassian sandbox. It is not a production network safety system, a maintenance approval system, or a commercially validated service. Do not submit personal information, credentials, confidential inventory, or live production network data to the demo.

## Information processed and why

- **Jira:** The app reads issue context, including issue identifiers, summaries, project information, labels, issue type, status, due dates, update timestamps, configured maintenance fields and coordination links, to display context and calculate modeled maintenance risk.
- **Jira Service Management, Confluence and Assets:** The app reads the configured demo resources needed for evidence requests, risk reporting and inventory validation. User-confirmed operations may create or reuse verification requests and risk reports, add Jira comments or links, and update the recommended maintenance dates. These operations do not approve maintenance.
- **Analysis and planning:** The app processes modeled maintenance schedules, network/resource identifiers, topology scenarios, outage durations, evidence costs and recommendations. The planning interface supports a manually imported NetBox JSON snapshot; it does not automatically synchronize with a live NetBox server. Use a synthetic, sanitized snapshot.
- **Rovo, Teamwork Graph and MCP:** These integrations expose or retrieve supported demo analysis and coordination context through Atlassian's services and applicable permissions. The app's external MCP tools are read-only and require authorized access when enabled.

The app does not intentionally collect user names, email addresses or Atlassian account IDs for its own persistent storage. Issue summaries and other user-entered content can nevertheless contain personal information if inappropriate records are used. Atlassian also handles user authentication, attribution and product activity according to its own service policies.

## Storage, access and retention

The application uses Atlassian-hosted Forge storage (KVS) for installation-scoped demo analysis history, timestamps and fingerprints, modeled risk data, request/report references and background audit processing. Jira and Confluence retain records created or updated by the confirmed operations, subject to site configuration and Atlassian product controls. Operational diagnostics may contain issue identifiers or error information.

The demo does not implement an automatic retention or deletion schedule or a separate user-facing data deletion interface. Stored demo records remain until removed or handled under the applicable Atlassian platform and site lifecycle rules. Site administrators should review the demo records and remove them when no longer needed. For questions about app-held data or deletion, use the contact below.

The current application does not intentionally export app data to independent developer-operated servers. Its Atlassian integrations operate through Forge and Atlassian product services. Atlassian's own processing is described in its [Privacy Policy](https://www.atlassian.com/legal/privacy-policy).

## User controls and limitations

Installation requires the appropriate site administrator and product permissions. The current demo has site-specific configuration identifiers and requires a suitably configured sandbox for its live integrations. Review any proposed write before confirming it; retain appropriate access controls over the demo projects and connected products. External MCP access should be enabled only when needed by an authorized administrator.

See [demo deployment and portability notes](docs/DEMO-DEPLOYMENT.md) for the current configuration limitations.

## Contact

Questions about this notice or the demo may be raised through the [project repository](https://github.com/tcetin704/hackathon). Do not include credentials, personal data, sensitive issue content or confidential network information in public repository discussions.

This notice describes the current demonstration implementation. It is not a claim of commercial, regulatory or production-readiness certification. It will need review as the application evolves beyond its synthetic demo scope.
