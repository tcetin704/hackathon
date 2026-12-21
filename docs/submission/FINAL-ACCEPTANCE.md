# Release readiness / acceptance record — 21 December 2026

**Status: NOT APPROVED FOR FINAL SUBMISSION.** No production deployment or official submission performed in this work. Existing shared installation URL points to an older production deployment. Independent clean-site test is pending; do not treat prior RSM-1 access as independent installation.

## Verified evidence
- Base source: feature/jury-demo-polish, 0f3fb38c73798154001dac56ad42ea78a654d449. Existing app ID unchanged. Release-readiness changes are isolated from existing development/production code.
- Live existing developer sandbox (RSM-1, routeguard-test DEV), 21 Dec: Quick Demo detect risk, optimize, compare, example workflow; 60→0, 32 schedules, 75-minute delay, USD 750 and illustrative net USD 299,250. Planner shared duct: 30→0, 5 schedules, 30-minute delay, USD 150 and illustrative USD 149,850 net. Validation UI displayed historic metrics. These clicks are genuine; example integration cards are not live API calls.
- Console observed “Sharing with anyone”; production last deployed Dec 20, 20:44 UTC; latest visible development deployment Dec 21, 13:40 UTC. Same app. No sharing settings were changed.
- 295 automated Node tests passed (engine and integration adapter suites; APIs mocked where applicable); nine regression scripts passed; Vite production frontend build succeeded. Build warning: 552.88 kB minified JS exceeds 500 kB advisory. Node ESM type warning is non-blocking. No claim of network-production reliability.
- Re-ran historical benchmark from SNDlib source files: 1,716 Abilene and 6,006 GÉANT cases, all matched; 41,580 capacity checks, 520 outage witnesses, 109 verified plans, identical risk totals, zero recorded failures. Raw results are included.
- Forge CLI installed; lint could not authenticate (NOT_LOGGED_IN). No token requested in chat. The separate headless UI smoke built its harness but browser executable was unavailable (Chromium binary missing); no browser smoke pass claimed. Existing live developer UI was tested separately.

## Prior acceptance findings and patch status
| Finding | Proposed fix | Verification |
|---|---|---|
| Standard users blocked from current risk and Graph | Separate configured read from admin config / writes; authenticated user read of all mapped records; non-admin prepare disabled execution | Local regression; clean-site runtime pending |
| Wrong return from historical demo | Fresh current-issue analysis signal on review | Build; live UI pending |
| Reachable but overloaded looked safe | Capacity warning separate from connectivity | Build; live UI pending |
| 60 vs 30 min and rate confusion | Explicit scenario distinction and named shared duct | Build; live UI pending |
| Expanded planner reset | Copy current valid custom model to modal; no reverse overwrite | Build; live Forge modal pending |
| TR mixed labels/roles/errors | Localized missing messages and labels | Localization script and build, full browser retest pending |
| Invalid job duration / cost | Field-specific warnings and validation feedback | Build; live UI pending |

## Clean-site acceptance matrix
All entries below must be checked using a distinct Atlassian account that is not an app contributor and a new site. Record timestamp, release version, observed result, screenshot or record ID, and status. No entry is marked passed in advance.

| # | Test | Status |
|---:|---|---|
|1|Install via official link after approved production deploy|Pending|
|2|Open any Jira issue, local Quick Demo without bindings; configure synthetic records|Pending|
|3|Quick Demo all steps, 60→0, USD figures|Pending|
|4|Custom planner + expanded copy|Pending|
|5|Add and remove device/link/job|Pending|
|6|Drag schedule bar and inspect minute, keyboard controls|Pending|
|7|Optimizer, 30→0 shared duct, rejected baseline|Pending|
|8|High traffic and tight maintenance window reject as expected|Pending|
|9|USD rate edits, nonnegative limits, separate SLA cap|Pending|
|10|Abilene and GÉANT interactive cases|Pending|
|11|Read configured Jira records as admin and standard user; deny unpermitted records|Pending|
|12|JSM verification action (only authorized development sandbox); otherwise expect production deny|Pending|
|13|Confluence report (only authorized development sandbox); otherwise expect production deny|Pending|
|14|Rovo and MCP actual configured tool calls|Pending|
|15|Teamwork Graph and Assets actual reads|Pending|
|16|Admin config yes; standard config no; sandbox write guard; production deny|Pending|
|17|EN/TR across all modes including errors|Pending|
|18|Log issues, fix and repeat; record immutable commit and environment|Pending|
|19|KVS history, Async Events audit in approved sandbox; no secret exposure|Pending|

Production has deliberately disabled configured external mutations; demonstrate writes in a separate authorized development sandbox, not by relaxing the gate for judge installations. The test matrix distinguishes those two environments.

## Interim jury rubric (not official judging)
Official five equally weighted criteria, 20 points each as an internal evaluation convention. Previous report: 16+15+16+15+13 = 75/100. The current development demo supports that prior assessment. The release candidate improvements are not live-verified, so retain the prior scores rather than award unearned points. A new final score requires a clean site test and finished video.

| Criterion | Prior | Evidence needed for final reassessment |
|---|---:|---|
| Technological Implementation | 16 | Independent install, real configured tool calls, standard-user read |
| Design | 15 | Modal copy, localization, risk transition in live UI |
| Potential Impact | 16 | Clear modeled economics and evidence story; no measured ROI |
| Innovation/Idea | 15 | Demonstrate full deterministic network-to-team workflow |
| Presentation | 13 | Actual under-five-minute end-to-end video, approved English materials |
| Total | 75 | Provisional; no final score yet |

## Final submission checklist
- [x] Category Apps for Specialized Industries identified.
- [x] Draft English Devpost story, captions, architecture/data flow, install guide and demo script.
- [x] Real development UI screenshots, explicitly labeled. Additional integration and final build screenshots pending.
- [x] Existing app identity and current distribution status checked.
- [x] Regression suite and frontend build.
- [ ] Forge lint result and final code review.
- [ ] Team approval and production deployment of exact release commit.
- [ ] Confirm official link installs that version in clean site.
- [ ] Complete independent acceptance matrix, fix/retest, obtain actual live tool output.
- [ ] Confirm data/license attribution (SNDlib); privacy policy current, including minimized audit metadata; permission scopes.
- [ ] Complete actual video, English, public YouTube under 5 minutes.
- [ ] Select category and applicable Rovo/MCP/Teamwork Graph bonus write-ups. Marketplace bonus not claimed unless listing/review evidence exists.
- [ ] Final team approval and authorized representative submits; no submission without approval.

Official rules: https://codegeist2026.devpost.com/rules — deadline Dec 22, 2026 noon Pacific (23:00 Türkiye), English materials, installation link, instructions, functioning app video; one grand and one bonus prize per submission maximum.
