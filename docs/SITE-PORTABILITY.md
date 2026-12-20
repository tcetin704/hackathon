# Site portability — phases 1–2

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

## Follow-up acceptance gates

1. Validate the draft service with real Forge KVS and permission APIs in a separate sandbox; no production deployment until confirmed. Add retention/migration and activation authorization before using drafts in live flows.
2. Extend read-only diagnostics to JSM request type/desk, Confluence space/parent, Assets schema/type, and stricter synthetic fixture horizon/resources compatibility.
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

Example binding data is in the unit test and inactive UI draft; IDs are deliberately fictitious. 29 isolated tests passed locally (including mocked Forge adapter, denied admin access, immutable revision conflicts and invalid binding diagnostics). Full Forge deployment and live regression are pending.
