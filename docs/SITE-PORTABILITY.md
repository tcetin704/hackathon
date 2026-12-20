# Site portability — phase 1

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

The validator is intentionally **not connected to production resolvers yet**.
The existing demo continues to use its existing configuration. No Forge scope,
storage migration, deployment or Jira write is part of this change.

## Follow-up acceptance gates

1. Implement an installation-scoped KVS configuration service with server-side
   admin authorization, validated reads/writes, and revision-aware persistence.
   Missing or invalid configuration must fail closed without falling back to
   another site's IDs. Do not store tokens in this binding object.
2. Add read-only binding diagnostics using permission-aware product APIs:
   field IDs/types, project/job labels, request type/desk relationship,
   Confluence space/parent relationship, Assets schema/type relationship.
3. Migrate every affected resolver (including schedule writes, stale fingerprints,
   history, Rovo, and MCP) together; preserve user permissions and explicit write
   confirmations. Do not accept client-supplied target IDs to bypass the mapping.
4. Create a separate contributor development environment and install in a distinct
   sandbox; verify with different identifiers. Keep original demo intact.
5. Run full engine/backend/frontend regression, lint and isolated confirmed write
   tests. Only then review release and main merge with the team.

Run the new unit tests from forge-app:
```sh
node --test tests/site-config.test.mjs
```

Example binding data is in the unit test; IDs are deliberately fictitious.
