# CutRoute — installation and first-use guide

## Official installation

Open the [CutRoute Devpost project](https://devpost.com/software/cutroute-prevent-network-outages) and select **Install CutRoute in Jira Cloud — Get the app**. The signed Forge distribution link is supplied there. Existing Forge app ID: `4b1d27b7-7c4a-4272-b1d6-91b37dfd026f`. No separate developer-operated backend is required.

1. Sign in as an administrator of a **Jira Cloud test site you own or administer**. The installation dropdown lists your eligible sites, not the developers' private sites. Select yours, review the permissions, and install Jira. Confluence is optional for the core demo; select it only if your site has Confluence and you want to explore its configured integration.
2. Open or create a work item in a dedicated synthetic test project. Select CutRoute in the issue app actions menu if the panel is not visible.
3. Open Risk overview, select English (EN) if needed and start Quick Demo. No CLI, API token, NetBox account, custom fields or dataset download is required.
4. Detect the conflict, find and verify a plan, and compare the original and proposed schedule. Expected worst modeled outage: 60 → 0 minutes, J102 +75 minutes, USD 750 illustrative waiting cost. This is not production maintenance approval.
5. Explore Planner > Build your network. Try the three presets, move a maintenance bar, inspect risk intervals, and add a device, link or job. Open the expanded planner. NetBox & SLA comparison has built-in cases; a local JSON import is optional.
6. Explore Abilene and GÉANT in Risk overview. Validation displays previously executed offline benchmarks, not a live test of the current Jira issue.

## Optional live Jira demo — automatic synthetic setup

A site administrator can exercise the configured server engine without manually creating fields or mapping numeric IDs.

1. In a dedicated test project, open a normal Jira task and choose **Set up a live Jira demo**.
2. Select **Check this test project**, review the target project and explicitly authorize creation of three synthetic issues.
3. Select **Create and connect demo tasks**. The app creates three clearly labeled demo maintenance tasks and stores synthetic metadata in Jira issue properties, then links them to its installation-scoped configuration. Existing issues and project settings are not changed by this setup.
4. Open one of the generated tasks and select **Analyze current issue**. Expected configured result: 15 modeled outage minutes in the independent-layout hypothesis and 60 in the shared-layout hypothesis, with a 75-minute shift reducing the worst modeled connectivity outage to zero.
5. If creation fails or times out, inspect the test project before taking further action. Automatic retries are intentionally disabled to avoid duplicate tasks.

This one-time, explicitly authorized setup is separate from maintenance writes. The [quickstart](../../forge-app/JUDGE_QUICKSTART.md) covers additional constraints and exercises. Older custom-field bindings are a legacy compatibility path, not a required judge step.

## Optional products and permissions

- JSM: an accessible service desk and compatible request type.
- Confluence: an accessible space and parent page.
- Assets: an accessible schema and compatible object type.
- Rovo, MCP and Teamwork Graph: applicable product capabilities, configured records and user permissions.

Optional mappings must be explicitly configured and validated. They are not provisioned by the automatic Jira demo setup. Disable an unavailable integration rather than guessing IDs. Configured read actions depend on the authenticated user's access.

**Safety boundary:** Production supports local practice, portable synthetic-task setup and configured read-only analysis. Existing-issue comments, links and schedule updates, JSM requests and Confluence reports are enabled only in separately authorized development sandboxes with the required allowlist, permissions and human confirmation. Assets, Rovo and MCP tools are read-only. No live network commands are issued.

## Release owners

Keep the existing Forge app ID and signed distribution link. Run regressions, build and lint before any new approved production deploy; rotate the link only when necessary. Confirm a separate test installation after a new runtime release. See the [acceptance record](FINAL-ACCEPTANCE.md) for observed results and outstanding checks.

References: [Forge distribution](https://developer.atlassian.com/platform/forge/distribute-your-apps/), [Codegeist rules](https://codegeist2026.devpost.com/rules).
