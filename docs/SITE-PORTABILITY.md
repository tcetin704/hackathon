# Site portability — phases 1–4h (historical development record)

> This log preserves earlier implementation phases and their test results. The final portable Jira demo can create and connect three authorized synthetic tasks using issue properties, without custom fields. For the current flow and verification boundaries, see [installation](submission/INSTALL.md) and [final acceptance](submission/FINAL-ACCEPTANCE.md).

This work starts from the preserved final integration release. The purpose is to
remove the dependency on one demo site's numeric identifiers without changing
the original deployment.

## Implemented in this branch

- A strict versioned binding validator (src/site-config.mjs) with no implicit
  defaults, arbitrary external URLs, credentials, or cross-project issue keys.
- Fourteen isolated Node tests, including different sandbox IDs, invalid/missing
  configuration, duplicate IDs, unknown keys, and explicit optional integrations.
- The three Jira jobs remain the synthetic fixture J101/J102/J103. The module
  cannot validate the existence, permissions, type or ownership of live records.

Phase 2 adds an inactive, installation-scoped KVS draft service and a collapsed Site setup section in the Jira panel. The server verifies the authenticated Jira user's global ADMINISTER permission before any configuration read, diagnostic or write. Nine read-only diagnostics check the six field schemas and three labelled synthetic Jira records. Optional JSM, Confluence and Assets mappings are explicitly NOT_VERIFIED until product diagnostics are implemented. Saving requires confirmation and a fresh server-side Jira check. Immutable draft revisions use strictly consistent KVS get and atomic FAIL_IF_EXISTS; at most 64 revisions are permitted before a maintenance migration. No draft can activate the existing live resolvers. No scope changes or deployment occurred.

Phase 3 validates the configured optional products with authenticated, read-only API calls:
- JSM: request type belongs to the selected service desk, and its creation fields accept
  the existing summary/description payload without other mandatory fields.
- Confluence: the selected parent page is current and belongs to the selected space.
- Assets: exactly one complete workspace is discoverable; the selected concrete object
  type belongs to that workspace and the selected schema.
- Disabled integrations are not queried. Denied, malformed or ambiguous reads fail
  closed. Saving revalidates all enabled bindings server-side. No raw API errors
  are returned. These checks do not establish permission to perform future writes.
- The manifest adds only the read-only `read:cmdb-type:jira` scope. An isolated
  deployment and any required consent/upgrade remain pending. No demo or production
  deployment was changed.

API references:
- https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-servicedesk/
- https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/
- https://developer.atlassian.com/cloud/assets/rest/api-group-objecttype/

Phase 4a introduces the administrator-only **Preview saved draft analysis** action.
It uses the latest saved revision, the authenticated user's Jira read permissions,
and the issue key from trusted resolver context. Client-supplied bindings and target
keys cannot select records. Enabled product diagnostics run again before preview.
The real engine consumes the three configured Jira jobs; the input parser is shared
with the legacy demo path. The fixed synthetic topology, resources R-A/R-B/R-C,
and fixture horizon still apply. Results expose modeled status and outage minutes,
not an action fingerprint, write proposal, or history record. An unsaved edit is
not previewed, and concurrent revision changes reject the response.
No configuration is activated, no Jira writes are made, and legacy integrations
retain their original bindings. No new scopes are required.

Phase 4b adds a separate, administrator-only configured Jira trial action plan:
- A real engine analysis of the saved draft yields a comment, verified schedule
  shift only on its target issue, and eligible conflict links. The plan fingerprint
  includes configuration, revision, current issue, source versions, and result.
- The server reconstructs the action from current records, not client-supplied
  target/field/date data, and requires an explicit confirmation for one action.
- Writes default to disabled. They require Forge DEVELOPMENT environment,
  exact trusted cloud ID matching `CW_SANDBOX_CLOUD_ID`, and exact project key
  matching `CW_SANDBOX_PROJECT_KEY`. The original CWMAINT project is excluded.
  Set these environment variables only for a separate synthetic private sandbox,
  following team review; do not enable them in the existing demo environment.
- Uses authenticated user calls for Jira comment/link/date update, with post-write
  verification for link and dates. Permanent atomic KVS claims prevent a replay
  of one exact action/snapshot, including concurrent attempts. If an outcome is
  uncertain or a claim is consumed, inspect Jira before preparing another plan.
  Claims need an operational retention/recovery policy before general release.
- Jira writes are not transactional with Jira reads or Forge KVS. A concurrent
  external edit between final reanalysis and write cannot be ruled out. Do not use
  synthetic trial actions on production maintenance or treat them as CAB approval.
- Legacy resolver proposal generation shares pure helpers; existing bindings and
  manifest are untouched. No deployment, environment flags, or actual Jira data
  were changed in this phase. New write tests use mocked Jira/KVS with the real engine.

Phase 4c extends the configured action plan to JSM, Confluence and Assets.
- A product action is offered only when its configured bindings pass fresh metadata
  checks. Disabled or failing products are not invoked for an action.
- JSM creates an evidence request using the configured desk/request type, verifies
  the returned request against those IDs, then attempts a symmetric Jira link.
  A link failure is shown as partial success; it does not trigger another request.
  A permanent claim is keyed by configured destination, project, service, horizon
  and evidence, so a new analysis snapshot cannot duplicate the same verification.
- Confluence creates a model-only report under the configured parent and verifies
  its space, parent, title, current status and fingerprint. The page ID is displayed
  without constructing a site-specific URL.
- Assets reads the configured concrete object type and schema through bounded AQL.
  Ambiguous workspace, incomplete inventory, unexpected object type or malformed
  identifiers fail closed; matching uses exact synthetic resource labels and only
  counts/status for the relevant resources are shown. No Assets records are changed.
  This is inventory presence verification, not proof of physical diversity or safety.
- Each JSM and Confluence destination additionally requires environment-specific
  exact allowlisting: `CW_SANDBOX_JSM_DESK_ID`, `CW_SANDBOX_JSM_REQUEST_TYPE_ID`,
  `CW_SANDBOX_CONFLUENCE_SPACE_ID`, `CW_SANDBOX_CONFLUENCE_PARENT_ID`.
  The earlier development-only cloud/project gate still applies. The read-only
  Assets check does not require write enablement.
- No scopes changed, no trial flags set, and no deployment or live product writes
  were made. Tests exercise the real engine and mocked authenticated product routes.
  Jira/Confluence/JSM writes remain nontransactional; same-snapshot replay guards
  do not constitute a production idempotency or recovery guarantee.

## Follow-up acceptance gates

1. Validate the draft service with real Forge KVS and permission APIs in a separate sandbox; no production deployment until confirmed. Add retention/migration and activation authorization before using drafts in live flows.
2. Verify the optional product diagnostics in a separate live site, including negative permission tests, and add stricter synthetic fixture horizon/resources compatibility.
3. Migrate every affected resolver (including schedule writes, stale fingerprints,
   history, Rovo, and MCP) together; preserve user permissions and explicit write
   confirmations. Do not accept client-supplied target IDs to bypass the mapping.
4. Create a separate contributor development environment and install in a distinct
   sandbox; verify with different identifiers. Keep original demo intact.
5. Run full engine/backend/frontend regression, lint and isolated confirmed write
   tests. Only then review release and main merge with the team.

Run the new unit tests from forge-app:
```sh
node --test tests/site-config*.test.mjs
```

Example binding data is in the unit test and inactive UI draft; IDs are deliberately fictitious. 74 isolated tests passed locally (including mocked Forge adapter, denied admin access, immutable revision conflicts and invalid binding diagnostics, product metadata and read-only API route checks, configured analysis with the actual engine, and gated Jira action trials). Full Forge deployment and live regression are pending.

## Phase 4d — configured read-only Rovo and MCP tools

- The three existing tool keys use a shared configured dispatcher. When a draft
  exists, only exact mapped maintenance issue keys are accepted. Each call
  requires current Jira administrator permission, fresh Jira binding diagnostics,
  authenticated reads and the existing analysis engine. Configuration revision
  changes invalidate the response. Corrupt or unavailable configuration fails
  closed; the original demo is retained only for its original keys when no
  draft exists.
- Configured risk and evidence responses expose modeled findings, not write
  authorization fingerprints or proposal tokens. The agent prompt explicitly
  requires read-only operation and distinguishes model results from approval.
- Configured Teamwork Graph checks source and target Jira identities using
  authenticated reads, queries the trusted installation site, and scopes
  results to mapped synthetic maintenance issues. It excludes unrelated issue
  summaries and internal ARIs from the response. Missing/partial Graph results
  are not evidence of physical dependencies. JSM verification links and the
  Jira UI Graph panel still need configured migration.
- No change to requested scopes or action keys; no deployment, environment
  changes or live writes performed. 84 isolated site-configuration tests passed
  locally, including mocked Forge calls for the new dispatcher. Live Rovo/MCP
  context, administrator authorization and Graph regression remain to be tested
  in a separate configured sandbox.


## Phase 4e — configured model analysis history

- The administrator draft panel can explicitly record a fresh synthetic model
  analysis or load saved summaries. This uses installation-scoped KVS, not
  Jira writes. Current administrator permission, saved revision, Jira
  diagnostics and authenticated access to all three records are checked on
  each call. The scope includes the saved revision, bindings, actual Jira
  record identities and synthetic model fixture. No caller-selected scope or
  issue ID is accepted.
- History is append-only through this application, using conflict-safe
  FAIL_IF_EXISTS writes, bounded to 20 entries per scope. Consecutive identical
  snapshots are deduplicated; when full, existing records are retained and
  the UI reports the limit. No retention or cleanup migration is implemented.
  Only timestamp, modeled status and per-scenario outage summaries are shown.
  No action authorizations, raw Jira records or actor identity are displayed.
- The comparison reports changes between the latest two saved snapshots,
  not measured avoided downtime, financial savings or actual service health.
  This is a synchronous model history comparison, not a migration of the
  existing asynchronous risk audit worker or a security/compliance audit log.
  Legacy demo history and audit paths are unchanged. Configured action
  execution auditing and asynchronous audit migration remain follow-up work.
- Tests: 94 isolated site configuration tests passed locally, including
  model comparison, concurrent deduplication, bounded storage, identity
  and revision separation, permission failure, and corrupted records.
  Live KVS behavior, performance, permissions and UI still need independent
  sandbox tests. No scopes were added, no deployment or live writes performed.


## Phase 4f — configured background risk audit and action outcome records

- A separate Forge Async Events queue and worker summarize the exact currently
  saved model history (up to 20 snapshots). The request is immutable, scoped to
  the configured history identity, and deduplicated for that exact set of
  records. The worker uses KVS only, not Jira or user credentials. Queue events
  contain only internal scope/request hashes; results are not exposed by
  caller-selected identifiers. Repeated deliveries cannot overwrite the first
  outcome; ambiguous submissions are not automatically retried.
- Queue submission needs explicit confirmation and status reads require fresh
  authorization and the same checks as configured history. The panel displays
  the audit corresponding to the *current* saved history, not an older audit
  after a new snapshot. There is no retry/reset or old-audit browser yet.
  Summary includes risk counts, modeled latest/maximum outage and last delta.
- Configured external write claims now atomically include minimized attempt
  metadata: revision, issue key, action kind, pseudonymous actor reference
  (hashed account ID), timestamp. A separate immutable outcome distinguishes
  confirmed, partially linked JSM, not executed, and unknown results.
  An outcome storage failure does not trigger another external write or turn
  a confirmed product result into a failure. The UI reports the audit status.
  Only claimed external writes are recorded, not denied requests, read-only
  Assets checks, or already-existing links. This is not a complete security
  audit or tamper-evident log. There is no audit log search/export or retention
  policy yet. Existing legacy claims and legacy risk audit queue remain intact.
- 105 isolated site-configuration tests passed locally. New tests cover pinned
  input, concurrent submission and delivery, ambiguous queue response, invalid
  input, authorization, and external write outcome recording. New consumer
  requires deployment to a separate development sandbox before live verification.
  No permission scope change, live deployment or main merge performed.


## Phase 4g — configured Jira panel and verified request Graph scope

- The existing Jira coordination panel now routes through the same configured
  read dispatcher as Rovo/MCP, taking issue and site identity from trusted
  server context. It is available on a Jira issue rather than hard-coded demo
  keys, but only authorized and mapped issues can return configured results.
  The original unconfigured demo keeps its legacy read path.
- Maintenance identity checks compare actual Jira issue IDs between analysis,
  live link reads and Graph. Mismatches are incomplete, not successful matches.
  The analysis action fingerprint now also binds available Jira issue IDs.
- After a configured JSM request is created and verified, the app records
  immutable provenance (source and request keys/IDs) in installation KVS,
  scoped to the exact binding revision and synthetic service/horizon. Graph
  only considers that request after fresh authenticated JSM reads confirm
  identity and desk/request type. Unregistered requests (including requests
  created before this phase), legacy requests, and requests of later binding
  revisions are not imported or guessed. A provenance failure is reported
  without retrying JSM creation. A coordination link is not completed
  evidence verification, physical network diversity or maintenance approval.
- The panel reports registered request verification status. Configured
  responses expose no internal ARIs or raw issue summaries.
- 113 isolated site-configuration tests passed locally. Tests include the
  actual mocked Jira panel adapter, foreign/mismatched identities, denied
  JSM requests, missing provenance and duplicate provenance writes.
  No scope change, live deployment or main merge; real Graph availability,
  indexing lag and JSM API response compatibility still require separate
  sandbox testing. No automated backfill/reconciliation is provided.



## Phase 4h — legacy integration isolation and release preflight

- Reviewed the registered Jira, JSM, Confluence, Assets, history, audit and
  Rovo/MCP code paths. The original demo host and numerical IDs are retained
  in legacy compatibility code, not treated as portable defaults.
- All ten legacy site-specific bridge registrations require an authenticated
  resolver context, an unconfigured KVS state, and an exact original demo
  canonical base URL returned by authenticated Jira serverInfo (not UI/model
  supplied data). The agent legacy fallback uses the same gate. Unknown,
  malformed or inaccessible state blocks legacy execution. No new scope.
- The main UI discovers the site mode server-side and hides legacy analysis,
  action and history controls on independent sites. Configured flows remain
  in Site setup. The original demo site rejects new draft saves; a separate
  canonical Atlassian Cloud site is required. This is an entry-point guard,
  not a transaction across KVS and Jira; in-flight calls are not cancelled.
  Custom-domain-only responses are deliberately not supported.
- 119 isolated site-configuration tests passed locally, including original-site
  save denial, forged site inputs, binding drift and fixed-destination
  resolver registration coverage. The current production deployment is
  unchanged. This is not a comprehensive vulnerability scan.

### Independent sandbox acceptance checklist

1. Verify the site is distinct from the original demo host; create a dedicated
   Forge development environment using the existing App ID and authorized
   contributor account. Do not overwrite the original development/production
   installation or use a production tenant.
2. Prepare the three synthetic Jira tasks and six mapped custom fields per the
   schema. Optional products may be null. Confirm Jira-only diagnostics and
   preview, then add optional bindings and revalidate. No actual network data.
3. Run configured Graph, Rovo/MCP, history, async audit and permission-denial
   cases. Verify unrelated keys and spoofed payloads fail; on an unconfigured
   independent site, legacy controls and direct calls must be blocked.
4. Only with explicit sandbox authorization, enable the exact development
   allowlist variables documented above; verify comments, links, date updates,
   JSM and Confluence in synthetic records, including replay and uncertain
   outcomes. Disable write flags after the test. No production writes.
5. Validate the original demo regression separately if a later release is
   requested. Do not merge or deploy production until the team reviews the
   live acceptance results and known limitations.
