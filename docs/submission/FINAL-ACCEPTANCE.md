# CutRoute — release readiness and acceptance record

Updated 22 December 2026. The project is a Forge demonstration prototype, not a network safety certification. This record supersedes the 21 December pre-deployment checklist. Evidence below is drawn from the team-recorded independent installation and sandbox tests, the current [Devpost project](https://devpost.com/software/cutroute-prevent-network-outages), and repository CI. Optional integrations and unfinished tests are not marked as passed.

## Current delivery status

- Delivery branch: `feature/portable-jury-setup`. Existing Forge identity: `4b1d27b7-7c4a-4272-b1d6-91b37dfd026f`. The team deployed production and subsequently installed the app on a separate Jira Cloud test site using the official distribution link. Production rebranding was deployed by the team. This document does not assert a newly verified production version number or a one-to-one match with a later documentation-only commit.
- Core independent Jira installation and portable setup succeeded. The official distribution link is provided through Devpost; choose a site you administer.
- [Demo video](https://www.youtube.com/watch?v=TOpA2JyMkgg) has been supplied and saved to the correct Devpost project. Public playback and duration below five minutes still require final confirmation.
- Official Codegeist submission must be completed with team approval. As of this record's last Devpost status check, it had not been sent.

## Validation evidence

- Historical benchmark on published SNDlib Abilene and GÉANT data: 7,722 modeled cases, 41,580 matching capacity intervals, 520 outage witnesses, 109 independently rechecked optimization recommendations. Maintenance is synthetic; GÉANT uses an assumed published module capacity. No observed outage or actual business savings are claimed. See [methodology](../GRAPH-NATIVE-BENCHMARK.md) and the adjacent raw JSON results.
- Before portable setup, the team recorded 295 automated Node tests and nine regression scripts passing, plus a Vite build. This is a historical run, not the current CI count.
- The portable-setup validation recorded 159 unit tests (including six setup tests), frontend build and three regression scripts before the final Rovo prompt-only currency fix. Adapter tests use mocked APIs where applicable.
- GitHub Actions run [230](https://github.com/tcetin704/hackathon/actions/runs/51009131430) for rebranding commit `e20ced2`: 142 engine tests passed; strict TypeScript failed because the runtime JavaScript re-export module had no companion declaration. A declaration-only correction is included in the delivery branch; consult the latest Engine CI run for its result. It does not change runtime behavior.
- The team recorded a successful production deploy and Forge lint; any new runtime release requires its own verification. No fresh deployment or Forge auth is implied by documentation and static-type maintenance.

## Acceptance matrix

| Check | Evidence / status |
|---|---|
| Independent installation | Passed: separate Jira site, official link, issue panel and core demo exercised. |
| Portable setup on separate site | Passed: three synthetic issues created (SAM1-12, SAM1-11, SAM1-13), connected to saved revision 1 and used by server risk analysis. 15/60-minute scenarios; 75-minute shift reduced modeled worst-case connectivity outage to zero. |
| Quick Demo and finance | Production core exercised. Synthetic example: 60 → 0 modeled minutes; USD 750 waiting cost and USD 299,250 illustrative net difference under editable assumptions. |
| Interactive planner | Dynamic additions, expanded model retention and timeline keyboard controls exercised. Shared-duct case and infeasible high-traffic/tight-window cases covered; full independent removal/drag coverage not separately recorded in final matrix. |
| Abilene and GÉANT | Both default historical exercises rechecked 45 modeled at-risk minutes to zero using a 45-minute delay. |
| Jira and Confluence | Real risk comment and report creation confirmed in explicitly authorized development sandbox. Production intentionally restricts existing-issue and external writes. |
| JSM | Existing evidence request verified and duplicate request blocked. New creation on the final revision remains to be independently retested. |
| Assets and Teamwork Graph | Configured Assets lookup confirmed; live development Graph matched two of two eligible Jira coordination links. Separate production Graph query returned a valid empty result. No claim of physical cable evidence from collaboration links. |
| Forge KVS and Async Events | Model history saved/read back; development background audit completed. |
| Rovo | Live development risk/evidence tools returned the expected model results. Prompt currency instruction corrected; post-fix conversational retest outstanding. |
| MCP | Read-only actions declared in manifest. Earlier integration evidence exists; external client execution on final revision remains to be independently retested. |
| Standard user, all language/error paths, and external NetBox file | Partial coverage; full final standard-user acceptance, complete localization retest and external NetBox JSON upload not independently repeated. |

The guided local demo is not a live product API invocation. Only specifically observed sandbox operations are live integration evidence. The production instance supports local practice, separately authorized synthetic issue creation and configured reads; no unrestricted maintenance writes. See [installation](INSTALL.md).

## Submission checklist

- [x] Category: Apps for Specialized Industries.
- [x] English Devpost narrative, engineering evidence and installation instructions.
- [x] Production installation and independent core demo tested; automatic synthetic Jira setup tested.
- [x] Demo video link saved in Devpost.
- [ ] Confirm YouTube video is public and under five minutes from an independent session.
- [ ] Review latest Engine CI result and ensure documentation reflects the current release.
- [ ] Complete any remaining optional integration/role acceptance where practical; do not claim unobserved results.
- [ ] Choose one applicable bonus category. Marketplace bonus requires listing or review evidence.
- [ ] Review and complete the official mandatory submission form and obtain team approval before sending.

Official rules: https://codegeist2026.devpost.com/rules; deadline 22 December 2026, 23:00 Türkiye (20:00 UTC). Historic internal rubric score 75/100 predates independent acceptance and the finished video; it is not an official judging result.
