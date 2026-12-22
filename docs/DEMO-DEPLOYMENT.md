# Demo deployment and portability — historical baseline

> **Historical reference (20 December 2026).** The release numbers, fixed IDs and clean-install status below describe the original integration baseline, not the final CutRoute distribution. For the current portable flow (no custom fields for new synthetic Jira demos), see [installation and first-use](submission/INSTALL.md) and [final acceptance](submission/FINAL-ACCEPTANCE.md). Preserve this history for reproducing the original sandbox only.

## Release baseline

- Tested source revision: `16f0a49` on `feature/final-integration`.
- Forge development: 7.4.0 (Jira panel notice and demo risk analysis verified live).
- Forge production: 2.1.0 (deployment and lint succeeded; a clean installation on another site has not yet been validated).
- Existing Forge app ID and the working development installation are retained.

CutWitness + RouteGuard is a Codegeist demonstration prototype, not a production network safety or maintenance approval system. Install only on a suitable sandbox/demo site and use synthetic records. The planner can compare synthetic scenarios or manually imported NetBox JSON; live automatic NetBox synchronization is not implemented.

## Installation prerequisites and limitations

Jira is required. Confluence is an optional connected product needed for the Confluence report feature. Jira Service Management and Assets functionality require the corresponding products, permissions and configured demo resources.

The installation link deploys the application, **not** the Jira projects, custom fields, service desk, Confluence space or Assets schema. Several current resolvers use identifiers from the original demo site:

| Integration | Current demo configuration |
| --- | --- |
| Jira maintenance project | `CWMAINT`; tasks `CWMAINT-1`, `CWMAINT-2`, `CWMAINT-3` with labels `cutwitness-demo`, `cutwitness-maintenance` |
| Jira custom fields | Job ID `customfield_10813`; Planned Start `customfield_10814`; Planned End `customfield_10815`; Affected Resources `customfield_10816`; Max Delay Min `customfield_10817`; Delay Cost Per Min `customfield_10818` |
| JSM evidence request | Service desk ID `13`, request type ID `317`, demo request project `CWVERIFY` |
| Confluence report | Space key `CWRISK`, space ID `3145733`, parent page ID `3145855`; report links currently use the original demo site's base URL |
| Jira Assets | Schema ID `16`, object type ID `147` |

These identifiers are site-specific and are not guaranteed to match equivalent objects on another site. Renaming or creating fields alone will not reproduce their numerical IDs. Do **not** use the live write operations against unrelated or production records. The synthetic analysis modes and planner can be evaluated independently of the demo Jira configuration. To reproduce the full live demo on another site, a developer must provision equivalent demo resources, reconfigure the site-specific bindings and validate all reads and writes on that installation; there is no automatic installer for those resources in this release.

## Verification scope

- Development live regression: Jira analysis, user-confirmed schedule update and restoration, comment, conflict link, JSM request reuse, Confluence page reuse, Assets matching, Rovo actions, KVS history, Async Events audit and Teamwork Graph.
- External MCP tested with OAuth, three read-only tools, and a rejected invalid issue key. External access was disabled after testing.
- The graph returned PARTIAL (one of two Jira coordination links); missing graph links are explicitly reported and are not network topology evidence.
- Synthetic risk results and `SAFE_IN_MODEL` do not approve maintenance and do not guarantee real network availability.
- Production deployment is not the same as a successful independent installation; clean-install verification remains a release follow-up.

## Data handling in the demo

The app reads Jira issue context and the configured maintenance fields, uses Forge-hosted KVS for demo risk snapshots, request/report references and audit results, and writes to Atlassian products only through the corresponding confirmed operations. The reviewed persisted schema contains demo issue and resource identifiers, timing and modeled risk data; it does not intentionally store user names, email addresses or Atlassian account IDs. Do not submit personal or production data to the prototype.

## Next development phase

Implement installation-scoped, admin-managed configuration and validation for Jira project and custom-field mappings, JSM service desk/request type, Confluence site/space/parent page and Assets schema/object type. Eliminate site-specific assumptions, preserve user permission checks and explicit approval for write operations, fail closed if configuration is missing or invalid, and test clean installation on an independent Jira/Confluence sandbox with distinct identifiers. Add onboarding diagnostics, migration and commercial-readiness checks before representing the app as generally portable or production-ready.
