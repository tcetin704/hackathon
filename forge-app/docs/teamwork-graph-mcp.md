# Teamwork Graph and Rovo MCP

## What it does

- **Teamwork Graph:** in the CutWitness issue panel, select **Check Teamwork Graph**. The Forge resolver reads the current Jira issue's direct coordination links and queries the actual Teamwork Graph service as the invoking user. It hydrates the issue using `objects(ids: ...)` and reads the curated `jiraWorkItemHierarchy` query without the optional kinds filter. This query shape was verified in the target site's live GraphQL Explorer. The kinds filter returned an underlying OperationNotSupported error there. It compares eligible related work item identities by ARI and issue key, not individual link types.
- Scope is limited to the three labeled CWMAINT demo tasks and their links to those tasks or CWVERIFY evidence requests. Unrelated work items are filtered out. Results describe visible coordination links, not physical routes, outages or approval.
- `MATCHED` means both sources agree for the returned eligible links; `PARTIAL` means discrepancies, incomplete rows or pagination; `NO_RELATIONSHIPS` means neither source returned an eligible link; `UNAVAILABLE` means Graph could not be checked. The current Jira links remain visible if Graph fails. The first 25 hierarchy relationships (including parent/child or issue links) are queried (the API's page limit); additional pages are disclosed, not assumed to be matches.
- **Rovo MCP:** the Forge `rovo:mcp` module exposes three existing/new GET actions: `cw-analyze-risk`, `cw-evidence-decision`, `cw-teamwork-context`. None changes schedule dates, creates Jira records or approves work. Each action runs with the invoking user's permissions. No external MCP server, token or custom egress is required.

## Deploy and verify

After building the frontend and deploying in development, upgrade the installed app to consent to the added `read:graph:issue:jira` scope. Retain the existing Jira and Confluence connections.

1. Open CWMAINT-2 and check the current issue links; use **Check Teamwork Graph**. Confirm that link keys and Graph status reflect the visible relationship data, and that the issue is unchanged. In the December 20, 2026 Explorer check, CWVERIFY-1 appeared in Graph, while CWMAINT-1 was only visible in live Jira; the expected status for that response is PARTIAL (1/2). If Graph is unavailable or partial, inspect scopes, indexing and user access; never treat that status as an all-clear.
2. Open CWMAINT-1 or CWMAINT-3 and repeat, including a task with no eligible links if available.
3. In Rovo Studio, configure a test custom agent with the three tools from **CutWitness Risk Tools**. Ask it to analyze CWMAINT-2, evaluate its evidence and check its coordination links. Verify the responses against CutWitness and ensure it does not claim it approved maintenance.
4. Check the tools reject a non-demo issue key. Run the automated test suite from the repository root: `node --test forge-app/tests/*.mjs`.

## Optional external MCP

External tool exposure is disabled by default. A site/org admin must enable the intended tools in Atlassian Administration (Apps > Sites > Connected apps) on the app installation, and the client user must consent to OAuth. The published Forge MCP endpoint format is `https://mcp.atlassian.com/forge/<appId>`, with the UUID from `app.id`. Enable only the three read-only tools if an external MCP demonstration is needed. Do not expose them just to claim an integration.

Both Teamwork Graph and Rovo MCP are Preview APIs. Atlassian requires `app.rovo` discovery metadata for MCP apps starting January 5, 2027; the locally available manifest validator does not yet allow that property, so update Forge tooling and add the documented metadata before that deadline.

Official references:
- https://developer.atlassian.com/platform/teamwork-graph/curated-queries/
- https://developer.atlassian.com/platform/teamwork-graph/direct-object-querying/
- https://developer.atlassian.com/platform/teamwork-graph/scopes/
- https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
