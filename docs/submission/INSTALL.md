# Installation and first-use guide (release candidate)
**Do not circulate production install link as the final version until deployment and clean-site acceptance complete.** Existing app ID: 4b1d27b7-7c4a-4272-b1d6-91b37dfd026f. Console on Dec 21 shows sharing with anyone, Jira required with optional Confluence connection, last production deploy Dec 20 20:44 UTC. No new app or link rotation required merely to update production.

## For judges — no terminal
1. Open the official installation link supplied by the team after acceptance. Sign in as administrator of your own Jira Cloud site, choose the site, review the app permissions, and install. Connect Confluence if testing the optional reporting integration; a site with JSM and Assets access is needed for their configured features.
2. Open or create a Jira work item in a synthetic test project. Select CutWitness from app actions if needed. Open Risk overview, choose English and start Quick Demo. No account for NetBox, API token, CLI, dataset download or configuration is needed for this local exercise.
3. Detect the conflict, find and verify a plan, and view the example Atlassian workflow. Expected 60→0 modeled worst-case minutes, J102 +75 min, USD 750 waiting cost; not production approval.
4. Open Planner > Build your network. Try all three presets, move a maintenance bar and inspect risk intervals. Add a device, link and a job. Open expanded planner. Select NetBox & SLA comparison for alternative schedules and built-in inventory cases. Imported JSON is optional.
5. Back in Risk overview choose Abilene and GÉANT for historical topology experiments; Validation is the previous offline benchmark, not a live Jira analysis.

## Optional configured workflow
This prototype requires an administrator to bind three synthetic Jira maintenance records. Use only a dedicated test project. Create six custom fields with types: Job ID (text), Planned Start/End (date-time), Resources (text), Max Delay (number), Delay Cost (number, USD/min). Make fields available on the three task screens. Create J101/J102/J103 with labels `cutwitness-demo` and `cutwitness-maintenance`. Set:
| Job | Relative start | Duration | Resource | Max delay | USD/min |
|---|---:|---:|---|---:|---:|
| J101 | 0 | 60 | R-A | 90 | 10 |
| J102 | 30 | 60 | R-B | 90 | 10 |
| J103 | 45 | 60 | R-C | 90 | 10 |
Use the fixed synthetic model horizon start **2026-12-20 01:00 UTC+03:00 (2026-12-19 22:00 UTC)**; calculate planned start/end from it and enter actual dates. The fixture horizon is 240 minutes. Check the Jira date-entry timezone. Use the exact fixture values (see shared/fixtures/demo-input.json if reproducing engine results). Site setup requires the numeric field IDs and actual issue keys, not these example labels. See [site portability](../SITE-PORTABILITY.md) for exact field binding schema and safeguards. Configure optional JSM service desk and request type (summary/description only mandatory); Confluence space and parent page; Assets schema/type and appropriate synthetic resource objects. Run diagnostics and save with explicit confirmation. If missing, disable optional integration rather than guessing data. Reopen the mapped issue and run the current Jira analysis. Read-only Rovo/MCP and Graph require user access to mapped records.

## Write-test boundary
Configured Jira comment/link/shift, JSM and Confluence writing are allowed only in a separately authorized DEVELOPMENT sandbox, with exact environment allowlists, administrator access and explicit confirmation. Production intentionally denies these writes. The judge's production install is a read-only decision/practice experience. Do not try to bypass safeguards. For a live integration demonstration, identify the distinct approved sandbox in the recording. Assets is read-only, and Rovo/MCP tools cannot authorize a write.

## Release owner only
From the approved commit, install dependencies using the lockfiles, run Node regressions, UI tests, frontend build, Forge lint and the development smoke test. Obtain team approval before `forge deploy --environment production`. Confirm app ID and all existing permissions. In Developer Console > Distribution copy the existing link once the new production deploy time is confirmed; don't generate a replacement unless necessary (rotation invalidates old links). Test with a separate non-contributor site administrator, followed by a standard user. Check any necessary upgrade consent. Never expose credentials or grant unnecessary permissions.

References: https://developer.atlassian.com/platform/forge/distribute-your-apps/ and https://codegeist2026.devpost.com/rules.
