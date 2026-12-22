# CutRoute | Prevent network outages before maintenance begins

**Category:** Apps for Specialized Industries — telecom, data centers and network operations.

**Elevator pitch:** CutRoute turns Jira maintenance plans into an explainable network-risk decision. It reveals hidden shared physical dependencies, calculates whether surviving links can carry a service, searches for a model-verified alternative schedule, and connects evidence and human review across Atlassian. Try the guided demo without importing any network data.

## Inspiration
Network maintenance is necessary, but a well-intentioned change can become an outage when independent teams unknowingly take down the last usable route. Our inspiration came from the gap between operational work management and physical network engineering. A change ticket may contain a date, owner and affected component; it rarely explains how that component interacts with other maintenance work or whether the remaining routes have enough capacity. We wanted a change-review experience that answers the engineer's next question, not another dashboard that only reports a problem after it happens.

## The problem
Imagine a telecom operator with three routes between a core router and a data center. The calendar shows three approved-looking jobs. A and C appear separate on a logical diagram, but might share a physical fiber duct. When B is also under maintenance, an apparently redundant network can become disconnected. Even where one route remains, its bandwidth might be insufficient. A CAB needs to know *which* jobs cause the problem, *when* the risk starts, *what* evidence is missing, and *which* schedule change is worth reviewing. Neither a simple calendar intersection nor an incident report provides this complete picture.

## What it does
CutRoute evaluates planned work before execution and provides an interactive planning and capacity-aware decision workspace. It translates a set of tasks into a concrete service-level explanation and a candidate plan, while keeping the final decision with people. The app distinguishes:
- No available route: the service cannot reach its destination in the model.
- Capacity shortfall: a route exists, but the model cannot deliver the required bandwidth.
- Insufficient evidence: an uncertain dependency or incomplete model prevents a definitive conclusion.
- Feasible in model: all evaluated constraints pass; this is **not** maintenance approval or an operational guarantee.

## How it works
1. Load the guided synthetic case, a historical network, or a user-built topology. An optional NetBox snapshot can be imported locally for comparison. In a configured Jira site, the server separately loads the mapped maintenance records.
2. Build a graph of nodes, links, capacities, resources and shared physical groups. Model possible physical layouts explicitly rather than inventing missing evidence.
3. Split time at changes in active maintenance. Remove affected nodes and links (including shared-group impacts); compute reachability and available flow.
4. Identify a small sufficient set of active jobs that disconnects the service. Compare outcomes across physical hypotheses and flag stale or missing evidence.
5. Search permitted start-time shifts, respecting duration, latest finish, delay and candidate limits; independently recheck a proposed plan in the relevant modeled scenarios.
6. Translate results into timeline, network view, economic assumptions and the next human action. Configured Jira actions use a fresh server analysis, not a local planner proposal.

## Detailed product walkthrough

### 1. Discover a hidden conflict in Quick Demo
Open CutRoute in a Jira issue. The guided demo uses built-in synthetic data, no NetBox credentials and no configuration for the local exercise. At minute zero only J101 is active; a hypothesized shared physical segment can indirectly affect C before J103 begins. Direct work and indirect effects are visually distinguished.

Select **Start: detect the conflict**. At minute 45 all three jobs are active and no complete route remains. Independent routes yield 15 modeled outage minutes; the shared A/C hypothesis yields 60. The user sees why uncertainty changes the result, not just a red warning.

### 2. Compare a better plan
Select **Find and verify a better plan**. The guided example tests 32 schedules and selects one 75-minute shift: J102 from minute 30 to 105. The worst modeled outage falls from 60 to zero minutes; the assumed 7,000 Mbps demand can be met. In the shared-dependency view, the surviving capacity at minute 45 is 10,000 Mbps. The proposal preserves the existing maintenance duration and fits the modeled four-hour window.

![Quick Demo comparison — deployed development build, synthetic exercise](images/comparison.jpg)

The editable financial example assumes USD 5,000/minute of full outage and USD 10/minute of waiting for J102. Current exposure is USD 300,000; proposed exposure is zero; modeled additional delay is USD 750. The illustrative net difference is USD 299,250. No measured savings are claimed.

![Financial example — editable assumptions](images/finance.jpg)

### 3. Turn the result into a team decision
Select **See how teams act in Atlassian**. The walkthrough shows examples of a Jira risk comment, JSM evidence request, Confluence report, Assets check, and Rovo/MCP and Teamwork Graph reasoning. These are explicitly practice outputs, not live tool invocations. The next button leads to the separately configured Jira workflow. A human decides whether to seek evidence, use a different window or reject a change.

![Guided Atlassian workflow — example outputs, not live calls](images/workflow.jpg)

### 4. Build and replay your own network
The interactive digital twin lets a user create and remove devices, choose their type, connect endpoints, assign Mbps capacity and label links by shared physical resource. Add node, link or shared-group maintenance; set start, duration, maximum delay and USD delay cost. Select source, destination, demand, horizon and latest finish.

Move a maintenance bar or use its keyboard controls, scrub the timeline, or click a risk interval. The graph and metrics recompute from active jobs. The user can see precisely which jobs are active, which edges are affected and which jobs alone explain an outage. Compare current and optimized views or use the expanded planner for more space. The editor is deliberately bounded (32 devices, 96 links, 24 jobs, eight concurrent jobs, 24 hours; search up to two shifted jobs and 600 candidates). It is a planning sandbox, not a live command interface.

Built-in cases include a known shared-duct conflict, high traffic (15,000 Mbps demand), and a tight window (latest finish 105 minutes). The shared-duct exercise directly targets the common duct; it is **different** from the uncertain physical layout in Quick Demo. In its default example five candidate schedules are checked, B moves 30 minutes, outage falls 30→0 and modeled delay costs USD 150 at USD 5/min. A constrained or overloaded case may not be solvable. The planner says so rather than manufacturing a successful recommendation.

![Interactive schedule comparison — deployed development build](images/planner.jpg)

### 5. Compare alternative schedules and inventory without exposing credentials
The NetBox & SLA comparison workspace compares the original and two what-if schedules, with an optional extra fault. It can inspect a manually exported NetBox JSON snapshot or use built-in inventory cases without importing a file. Device and connection names make the model understandable. The underlying inventory checks support missing or changed resources, stale evidence and topology drift. No automatic NetBox sync or direct browser API token is required.

The SLA estimate uses editable remaining allowance, per-minute charge, compensation cap and number of service customers, with an explicit distinction between full outage, bandwidth shortfall and a commercial estimate. This translates planning decisions into comparable consequences without claiming contractual liability.

### 6. Explore historical networks
Select Abilene, a historical US research network with 12 nodes and 15 links, or GÉANT, a historical international research network with 22 nodes and 36 links. Pick a demand and test simulated maintenance. These use historical SNDlib topology and scaled demand inputs, not actual outage logs. The datasets are not the synthetic five-node Quick Demo. The validation tab links to the repeatable methodology and reports aggregate outcomes separately.

![Offline benchmark summary in the deployed UI](images/benchmark.jpg)

## Key features and development evolution
The following is a capability grouping, not a claim that every integration is available on a blank site with no setup.

| Engine/workspace generation | Capability and operational value |
|---|---|
| V1 | Route and maintenance overlap analysis: exposes the time intervals where all complete paths fail. |
| V2 | Graph-native topology, shared resources and minimum outage witnesses: explains dependency-induced outages without relying solely on route lists. |
| V3 | Evidence and cost decision: asks a specific question when physical independence is uncertain and compares verification vs model delay. |
| V4 | Schedule optimization: proposes a bounded feasible shift instead of simply rejecting work. |
| V5 | Inventory snapshots, topology drift and freshness: identify changes requiring renewed analysis. |
| V6 | Max-flow capacity guard: detect an overloaded surviving route even when connectivity exists. |
| V7 | Evidence cost and uncertainty: compare conditional verification outcomes without inventing an answer. |
| V8 | Graph scope reduction and scalability: prune irrelevant branches while retaining relevant service dependencies. |
| V9–V12 | Productized planning: alternative calendars, NetBox snapshot import, injected faults and SLA impact, interactive digital twin, configurable editor, time replay and constrained optimization. |
| Product experience | Quick Demo, historical-data selector, expanded planner, localized EN/TR interface, separate decision and validation views, financial estimates, and integration discovery. |

## Atlassian integrations
- **Jira:** The issue panel is the decision workspace. Portable setup creates three explicitly authorized synthetic Jira issues using issue properties; legacy configured custom-field bindings are still supported. Fresh server analysis reads the three bound synthetic tasks. In an explicitly authorized development sandbox, a confirmed action may post a risk comment, link conflicts or update planned dates on the eligible issue. No automatically approved change.
- **Jira Service Management:** A configured service desk and request type can receive a narrowly scoped evidence question (e.g. whether A and C share physical segments). The application verifies the returned request and attempts a relation to the source issue; a partial link is reported honestly.
- **Confluence:** A configured space and parent can receive a model-only decision report for handover and CAB review. The application checks the created page's destination and identity. This is not a sign-off document.
- **Assets:** Read-only evidence lookup checks relevant resource presence in a configured schema/object type; inventory records are not altered. Presence does not establish physical route diversity.
- **Rovo Agent:** The CutRoute Risk Assistant helps users ask why a shift is proposed or which evidence is missing. It calls deterministic analysis tools rather than relying on generated numbers.
- **Atlassian MCP:** Three defined GET actions expose scoped model results to compatible clients: `cw-analyze-risk`, `cw-evidence-decision`, `cw-teamwork-context`. Configured Jira data is fetched again and responses deliberately omit raw bindings and write authorizations.
- **Teamwork Graph:** The graph context compares permission-filtered Jira relationships with Teamwork Graph relationships for configured issues and eligible verification requests. It reports matching, partial or unavailable context. Collaboration relationships are not physical cable dependencies.
- **Forge KVS:** Revisioned installation configuration, bounded analysis history and action attempt/outcome records. Atomic claims prevent duplicate attempts for the same scoped action snapshot.
- **Forge Async Events:** A background queue summarizes stored model history without calling Jira from the worker; it records the outcome separately and keeps the interactive panel responsive. This is a modeled history audit, not a complete compliance log.

The optional Cloud products must be installed, configured, licensed where applicable, and accessible to the user. The production distribution intentionally keeps configured external writes disabled. Write demonstrations must be captured in a designated development sandbox, not represented as available to every judge installation. The read-only and practice paths remain usable without write permissions.

## Technical architecture
Built on Forge with React/Vite Custom UI, JavaScript/TypeScript engine modules, Forge Functions and Resolvers, KVS and Async Events. The manifest declares the Jira panel, Rovo agent, Rovo MCP actions, and consumers. Local simulations are separate from the server action path. The browser communicates with Forge through the Atlassian bridge; optional product adapters use scoped Atlassian APIs as the authenticated user. The expanded planner carries the valid edited local model into the larger workspace; production testing confirmed retained device, link and job counts.

See [Architecture and data flow](ARCHITECTURE.md).

## Algorithms and mathematical foundations
Let G=(V,E) be a graph of devices and connections with nonnegative capacities c(e). A maintenance job j has a half-open interval [s_j,s_j+d_j) and affected resources. For each interval between consecutive job start/end events, compute the active set A(t). Expand direct and shared-resource failures to disabled edges/nodes and form G_t.

Reachability of the destination from the source determines modeled connectivity. Maximum flow F_t on G_t is compared with demand D. If disconnected, record outage; if connected but F_t < D, record capacity shortage. Max-flow/min-cut reasoning gives a bottleneck explanation. For a single directional demand, splitting over paths is allowed; this is not a multi-commodity routing simulation or routing-convergence model.

A minimum-cardinality outage witness is a sufficient subset of active jobs whose combined resource failures disconnect the service; the bounded search checks smaller sets first. It differs from a graph min-cut: the witness is a set of maintenance work, including shared resources. Independent physical scenarios are evaluated separately, and missing evidence is reported rather than presumed safe.

Optimization explores permitted discrete nonnegative shifts Δ_j over a bounded candidate space, with constraints on latest finish, per-job maximum delay, simultaneous work and configured horizon. Candidates are evaluated with the same reachability and flow logic, and feasible proposals are rechecked. The guided/current connectivity and local capacity optimizers have different search scopes; the displayed objective and limit govern the result. Search exhaustion is not proof that no schedule exists outside the tested space.

Verification can be economically valuable: compare modeled evidence cost (e.g. USD 250) to modeled waiting cost (e.g. USD 750). These inputs do not imply that verification eliminates the need for a shift. A missing or stale attestation remains unresolved until a person supplies reliable evidence.

## Innovation and competitive differentiation
Our contribution is the combination of temporal network failure analysis, physical-dependency uncertainty, flow feasibility, explainable maintenance-job witnesses, constrained schedule search and evidence economics in an Atlassian change-review flow. This is intentionally a prevention workflow, not a generic incident enrichment tool or simply AI chat over tickets. A calendar can show overlap; a topological model explains which work jointly threatens a service; a flow model tests whether surviving connectivity is useful; the coordination layer turns that finding into actionable requests and reports. The agent explains results that come from a deterministic engine. We do not claim to be the first or prove superiority over every commercial planning system.

## Business impact and financial value
For network operations teams, the product aims to reduce manual cross-ticket checks and give engineers and CAB reviewers the same evidence. The financial view makes risk decisions easier to communicate. For a full-outage rate R, modeled current exposure = R × current full-outage minutes; proposed exposure = R × proposed full-outage minutes. Net scenario difference = avoided exposure − sum of additional waiting costs. The rate is user editable; it is not a universal telecom rate. SLA calculations are separate assumptions and must not be double-counted. Neither revenue impact nor actual savings is measured by the prototype.

This supports telecom, enterprise NOCs, data center operators and managed network service providers that coordinate planned work across teams. A pilot should run in shadow mode on anonymized inventory and compare predictions with engineer assessment before being used for real change decisions.

## Testing and validation
The offline historical benchmark recorded 7,722 cases across 594 single-direction demands and 13 schedules each (12 seeded synthetic maintenance schedules plus baseline). An independent Dinic max-flow oracle matched 41,580 capacity intervals, 7,722 outage results and 520 outage witnesses; 109 proposed plans were independently rechecked.

| Historical network | Cases | Capacity checks | Verified proposals | Modeled risk before → after |
|---|---:|---:|---:|---:|
| Abilene | 1,716 | 9,240 | 65 | 19,680 → 18,315 |
| GÉANT | 6,006 | 32,340 | 44 | 3,090 → 1,770 |
| Total | 7,722 | 41,580 | 109 | 22,770 → 20,085 |

Units in the last column are service-minutes aggregated over modeled cases, not observed network downtime. The overall decrease is 2,685 (11.8%). Some schedules could not be resolved within constraints; optimization is not universally successful. GÉANT uses a hypothetical 40,000 Mbps capacity module per link; demands are assessed independently, not simultaneously.

The engine is covered by automated regressions for shared groups, interval boundaries, capacity and baseline failures, invalid windows, concurrency, constrained search, immutability, localization and historical fixtures. Adapter tests employ mocked product APIs; their results are not proof of live integrations. Production was installed on a separate Jira site, and the automatic synthetic-task setup and configured risk analysis were exercised there. See the [acceptance record](FINAL-ACCEPTANCE.md) for remaining optional integration and role checks. See the [benchmark methodology](../GRAPH-NATIVE-BENCHMARK.md).

## Security and privacy
The local replay and NetBox import are not sent into the configured Jira action workflow. Users should not paste secrets or production network data into the demo. The configured path uses Forge installation-scoped storage and permission-filtered Atlassian APIs. Administration, fresh revision and record checks, action allowlists and explicit confirmation gate sandbox mutations. The agent/MCP tools are read-only. The background audit processes minimized KVS data, not a direct Jira write. No live network commands are issued. The prototype does not provide production maintenance approval, live telemetry, simultaneous multi-service guarantees or a complete security audit. Keep the privacy disclosure aligned with the final deployed code, including any minimized actor reference in audit records.

## How to install and configure it
Open the official Forge installation link on the [CutRoute Devpost project](https://devpost.com/software/cutroute-prevent-network-outages). A Jira site administrator selects their site and consents to the scopes. A user opens any Jira work item and selects CutRoute in app actions if the panel isn't visible. Start Quick Demo; no CLI, dataset download or NetBox account is needed for this exercise. For configured server analysis, a site administrator can select Set up a live Jira demo, check the test project, explicitly authorize creation and connect three synthetic issues. No custom fields or manual numeric ID mapping are needed for that route. Optional JSM, Confluence and Assets still require validated product bindings, as explained in the [installation guide](INSTALL.md). No sample action automatically modifies production data.

## How we built it
We started with deterministic route conflict detection. We extended it to graph modeling, evidence uncertainty, capacity and bounded scheduling, then built domain-specific UX with timeline replay and clear scenario comparisons. We integrated these capabilities into the Forge issue panel and native Atlassian APIs, added scoped read-only agent tools and a history workflow, and tested both small fixtures and historical networks. We built the guided experience to communicate the value in under a minute and preserve the deeper controls for network engineers.

## Challenges we ran into
- Logical redundancy is not physical diversity: model explicit alternative hypotheses instead of treating missing attestations as proof.
- Reachability is not capacity: test surviving flow and reject infeasible baseline demand.
- Candidate growth: use graph-native analysis and bounded, constrained scheduling; make the search limit visible.
- Integration portability: Jira IDs, JSM request types, Confluence spaces and Assets schemas vary across installations. Use validated site mappings and keep local practice independent.
- Operational trust: fresh records, scoped actions, human confirmation and no unsupported production guarantee; do not let an agent authorize a risky change.
- User experience: translate technical failures into time, causes, bandwidth and a financial scenario; provide distinct visual markers and bilingual navigation.

## Accomplishments that we're proud of
A small synthetic case illustrates why a reasonable-looking calendar can fail and how a verified model plan can eliminate risk. The same engineering core is exercised on two historical network datasets without relying on a fixed three-path route list. The independent oracle and explicit no-plan outcomes build credibility. We also connect the decision to the tools where network operations teams coordinate, rather than requiring a separate reporting ecosystem.

## What we learned
A useful network tool needs to explain why, not only compute a status. Unknown evidence needs to become a human task, not disappear from the model. Financial examples must retain assumptions. A compelling demonstration must have a low-friction local entry and a clearly separate, authorized configured workflow. Native work management and agent context help teams coordinate, but do not replace physical network measurements.

## What's next for CutRoute
After successful independent installation and portable setup, remaining role and optional integration acceptance plus a controlled proof of concept with customer-owned, anonymized inventory are the next steps. Longer-term opportunities include larger topology performance profiling, automated inventory synchronization with explicit consent, time-varying traffic, multiple concurrent services, richer routing constraints, and an operational audit retention policy. Any use in a live maintenance process requires validated evidence, production-grade security and authorization, and a human CAB procedure.

**Built with:** Atlassian Forge, Jira, Jira Service Management, Confluence, Assets, Rovo, Atlassian MCP, Teamwork Graph, Forge KVS, Forge Async Events, React, Vite, TypeScript, graph algorithms and SNDlib historical network datasets.

**Submission status:** the current Devpost project has production and independent core acceptance evidence and the [demo video](https://www.youtube.com/watch?v=TOpA2JyMkgg). Earlier screenshots remain genuine development-site captures; see the [acceptance record](FINAL-ACCEPTANCE.md) for exact verification scope. Official contest submission requires team approval.
