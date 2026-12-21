# CutWitness + RouteGuard: a three-minute walkthrough

**One maintenance decision, explained and rechecked.** Prevent overlapping changes on apparently redundant paths from silently disconnecting a service.

## Try it without configuration

After installing the Forge app, open a Jira issue and open the CutWitness issue panel (look under the issue app/add menu if it is not already visible). In **Risk overview**, select **Try the 3-minute demo**. The sample runs locally inside the panel and requires no custom fields, admin draft, external credentials, or Jira writes.

1. **Detect:** Overlapping maintenance shows 15 modeled outage minutes with independent routes and 60 with a shared physical segment. The connection-only proposal moves J102 by 75 minutes.
2. **Understand:** Read the decision summary, compare the two scenarios, and inspect the timeline and affected cables.
3. **Simulate:** Open **Check capacity & maintenance window**. Normal traffic assumes 7,000 Mbps demand and 10,000 Mbps per cable. Use **Find verified plan**: the bounded optimizer rechecks the proposal against both connectivity and modeled capacity.
4. **Decide:** Enter a common latest finish of +150 minutes and find a plan again. Two jobs must move instead (J101 +90 and J103 +45 minutes). All jobs finish by minute 150. At +120 minutes no feasible plan is found within the modeled search bounds. At +90 the existing jobs already violate the cutoff. This is a local simulation constraint, not a persisted CAB policy.
5. **Challenge assumptions:** Try heavy traffic (15,000 Mbps) and excess demand (40,000 Mbps), then run the optimizer. Neither should receive a verified plan. Switch to **Rescheduled maintenance** for 0 modeled outage minutes, or **Missing evidence** to see why incomplete coverage cannot authorize a verified plan.

## Explore integrated workflows

**New portable setup (administrator):** Open a normal task in a dedicated test project, select **Set up a live Jira demo** → **Check this test project**, review the project and confirm three new synthetic tasks. Choose **Create and connect demo tasks**; open one of the linked tasks and analyze it. No custom fields or JSON are needed for this route. The tasks store synthetic maintenance metadata in Jira entity properties, which are not confidential or live telemetry. Existing issues and settings are untouched. If creation fails or times out, inspect the project; automatic retries are intentionally disabled to avoid duplicates. This one-time creation is separately authorized; existing maintenance write operations remain disabled on portable configurations. Optional JSM, Confluence and Assets still require appropriate product bindings and authorized sandbox permissions.

On an explicitly configured demo Jira site, select **Analyze current issue** rather than the sample. Follow **Review Jira actions** to inspect the configured draft, diagnostics and confirmed actions. Existing workflows can post comments, link demo maintenance issues, create a JSM verification request, and publish a Confluence report where enabled. Teamwork Graph and read-only MCP/Rovo tools provide the configured context. These are separate from the sample and require the appropriate demo bindings and permissions.

The new optimizer cutoff is not transmitted to the existing configured action workflow. Inspect the separate action plan before confirming any write.

## Reproduce checks

From the `forge-app` directory, using Node 24:
```sh
node scripts/judge-experience-regression.mjs
node scripts/digital-twin-regression.mjs
node scripts/workspace-ui-regression.mjs
```

The Validation tab displays previously executed offline benchmarks on historical Abilene and GÉANT topologies with modeled maintenance and scaled traffic. It is not a benchmark of the current Jira issue.

**Scope:** All results are modeled. The interactive demo uses synthetic topology and assumed bandwidth, not live telemetry; neither a verified model plan nor a zero-outage preview is approval to perform a maintenance change.
