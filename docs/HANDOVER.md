# CutRoute — historical development handover

> **Historical baseline:** This handover describes the 20 December integration release then named CutWitness + RouteGuard. It is not the current installation guide. See [current installation](submission/INSTALL.md) and [acceptance record](submission/FINAL-ACCEPTANCE.md) for portable setup and separate-site evidence.

Updated: 20 December 2026.

## Preserved release

- Work from `feature/final-integration`. The tested application source baseline is `16f0a49`; the subsequent commits add documentation.
- Development 7.4.0 and production 2.1.0 were successfully deployed. The installation landing page was checked; an independent end-to-end installation is still pending.
- Keep the existing Forge app ID `4b1d27b7-7c4a-4272-b1d6-91b37dfd026f` in `forge-app/manifest.yml`. Do not register a new app or transfer ownership.
- [Forge app console](https://developer.atlassian.com/console/myapps/4b1d27b7-7c4a-4272-b1d6-91b37dfd026f/overview) and [distribution page](https://developer.atlassian.com/console/myapps/4b1d27b7-7c4a-4272-b1d6-91b37dfd026f/manage/distribution). Copy the current signed installation link from Distribution; share it with the intended test-site administrator.
- The original demo is on the existing `one-atlas-w8t8a.atlassian.net` site. Do not replace its installation, delete its records, or overwrite the working environment while testing new changes.
- [Demo deployment and portability](DEMO-DEPLOYMENT.md) describes all six Jira custom fields, maintenance record keys/labels, the JSM service desk/request type, Confluence space/parent page and Assets schema/type. These are site-specific bindings, not a portable installation configuration.
- [Privacy notice](../PRIVACY.md). Use only synthetic/sanitized data. Never commit credentials, API tokens, private keys, customer data or real inventory exports.

## Access and credentials

Use your own Atlassian account and Forge CLI login. The appropriate contributor role for independent development and production deployment is Deployer; application ownership remains with its existing owner. Product and test-project access must be granted separately by the site administrator. Do not borrow an owner's credentials. Production log viewing is a separate permission. Access is not confirmed merely by this document; verify the actual invitation, role and product membership.

## Windows PowerShell: retrieve and validate the branch

With a supported Node.js version (CI uses Node 24), Git, and current Forge CLI installed, start from the repository checkout.

```powershell
git fetch origin
git status --short --branch
git switch feature/final-integration
git pull --ff-only origin feature/final-integration
git log -1 --oneline

cd forge-app
npm.cmd ci
npm.cmd exec --yes --package=typescript@5.9.3 -- tsc --noEmit -p tsconfig.json
node --test src/engine/tests/*.test.mjs
node --test tests/*.test.mjs

cd static/hello-world
npm.cmd ci
npm.cmd run build
node tests/smoke.mjs
cd ../..
forge.cmd lint
```

For a new local clone, first run `git clone https://github.com/tcetin704/hackathon.git` and enter its directory. If the branch is not yet local, run `git switch --track origin/feature/final-integration` instead. Resolve unexpected working-tree differences without discarding someone else's changes. Chrome is needed for the frontend smoke test; set `CHROME_BIN` if necessary. The previously reported integration baseline passed 142 engine and 30 backend tests; rerun and verify actual results before the next release.

## Deployment and regression

1. Sign in with your own Forge credentials using `forge.cmd login` and verify access to the existing app in the developer console. Confirm the manifest ID. 
2. Use a separate development environment and separate sandbox to test new work. The first unqualified `forge.cmd deploy` may ask you to name a contributor-specific default development environment. Use the actual environment name in later commands, and do not assume `development` is your private environment.
3. After building Custom UI and passing lint, deploy to your development environment. Example, after creating/selecting that environment: `forge.cmd deploy --environment <your-dev-environment>`. For scope changes, inspect the manifest diff and required permissions; approve a major-version rule only after review (`--approve MAJOR_VERSION_RULE`).
4. If you are an administrator of the separate sandbox, install the same existing app there using `forge.cmd install --environment <your-dev-environment> --site <your-sandbox>.atlassian.net --product jira`. For an existing installation and a new major version use `forge.cmd install --upgrade ...`. Ensure associated Confluence is connected when needed. Use `forge.cmd install list` to check installations.
5. The independent sandbox must have its own valid demo projects, field mappings, JSM request type, Confluence space and Assets configuration. The current release uses fixed identifiers; a successful installation alone does not prove the data bindings are correct. Do not run write tests against unrelated data. Implement and verify the dynamic configuration before claiming portability.
6. Only release after review, regression and coordination with the owner. From the rebuilt app root, run `forge.cmd deploy --environment production` for an approved release. Review major-version upgrades explicitly; site administrators may need to upgrade installed apps. Do not deploy to the original demo or production as an experiment. Keep `main` merge and branch cleanup under team review.

### Live demo checks

The original demo is already configured. Use the existing CutWitness panel in CWMAINT-2 and preserve synthetic records and their prior state. For destructive or write tests, prefer a dedicated copy in an independent configured sandbox. Confirm each write manually and restore original test dates.

- Initial J101 / J102 / J103 synthetic schedule starts at minutes 0/30/45, with 60-minute durations. Expected modeled outages: independent 15 min, shared-ac 60 min, `CONFIRMED_OUTAGE`. Recommended delay: J102 +75 min, cost 750 TRY, E-001 verification cost 250 TRY.
- Jira schedule update: in the original configured scenario, J102 moves from 01:30–02:30 to 02:45–03:45 Istanbul time; rerun and expect `SAFE_IN_MODEL` and 0 min in each scenario; restore 01:30–02:30. Capture results only on synthetic demo tasks. Check fingerprint/stale-analysis rejection, explicit confirmation, comment and conflict-link behavior without duplicate or unapproved writes.
- JSM evidence request and Confluence risk report: check existing demo request/page reuse and absence of duplicates; validate errors in an isolated copy.
- Assets: validate all three demo resources. KVS: confirm analysis history. Async Events: confirm audit reaches COMPLETED. Rovo: use the CutWitness Risk Assistant and compare risk/evidence answers against the same fresh Jira analysis.
- Teamwork Graph: compare permission-filtered links against Jira. The prior live result was PARTIAL (1 of 2 eligible links); this is not a failure of the physical topology model and must not be hidden.
- MCP Inspector: [Teamwork Graph and MCP guide](../forge-app/docs/teamwork-graph-mcp.md). The three read-only tools were tested with OAuth on valid demo keys and invalid-input rejection. External exposure was disabled after the test. Re-enable only the explicitly authorized tools for an agreed test, then restore the original setting. The manifest already contains `app.rovo` metadata and lint passed; the older note in the MCP guide about missing metadata is superseded.
- V1–V8 and Maintenance Planner V9–V12: use the [planner walkthrough](NETWORK_PLANNING.md), [advanced UI guide](ADVANCED_UI.md) and [NetBox lab](NETBOX_LAB.md). The NetBox lab test is a separate synthetic REST-export/import workflow, not live synchronization.

## Known limitations and next work

- `SAFE_IN_MODEL` is conditional simulation evidence, not live service assurance or approval. Fixed synthetic scenarios and Jira-based maintenance analysis are distinct data flows.
- No automatic live NetBox synchronization; the current planner uses locally imported JSON. Limits, supported topology types, evidence freshness and SLA assumptions are documented in the planner guide.
- Site-specific identifiers prevent plug-and-play full live integration; an independent configured installation remains to be tested.
- Graph can be partial or unavailable; preserve truthful status and permission checks. Preview APIs may change.
- No broad commercial deployment, retention automation, real-network validation, or general compliance certification is claimed.
- Continue with dynamic Jira/JSM/Confluence/Assets mapping, independent sandbox tests, NetBox synchronization, decision/evidence refinement, real-case/performance validation (sanitized and authorized data), commercial-readiness review, README, architecture diagram, and contest materials. See [tasks](TASKS.md).

Do not store personal login information in this document. Do not merge to main without team coordination; leave the existing branches intact.
