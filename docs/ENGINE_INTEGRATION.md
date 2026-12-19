# CutWitness + RouteGuard — Integration and acceptance checklist

## Starting point (19 December 2026)
Engine v1-v4 are merged in main at 4864dc0. Taha confirmed 58 standalone runtime
tests and strict TypeScript checks locally on Windows. No Forge deployment or
Atlassian product integration has yet been verified. Engine CI is added by this
handoff; check the GitHub Actions result before declaring CI green.

## Work ownership
- Taha: forge-app/src/engine/, engine tests, engine CI, docs/progress-taha.md.
- Zeynep: Forge scaffold, resolver, manifest, UI, Jira/JSM/Confluence/Rovo
  integrations, docs/progress-zeynep.md.
- Both: docs/CONTRACT.md and forge-app/src/shared/ are a shared contract. Do not
  change them without agreement.
- Use separate feature branches, PRs and regular progress commits; do not force
  push or overwrite one another's work. Merge main into your own active branch
  after a teammate's PR merges.

## Zeynep: start from the real repository
Accept the collaborator invitation first. If not cloned:
```powershell
cd $HOME
git clone https://github.com/tcetin704/hackathon.git
cd hackathon
```
If already cloned, go to your existing repository. Check status first:
```powershell
git fetch origin
git status --short --branch
git switch main
git pull --ff-only origin main
git switch -c feature/forge-app
git push -u origin feature/forge-app
```
Use the commands above only for a clean checkout and a not-yet-created branch.
If you already have uncommitted work, preserve it first; never discard it to
switch. If the branch already exists, switch to it and merge origin/main instead.
Send the branch link and your actual Forge CLI setup output to Taha.

Create the Forge scaffold in a separate temporary folder, then copy only its
necessary manifest, packages, UI and resolver files into forge-app. Do not
replace forge-app/src/engine or forge-app/src/shared. Register one shared Forge
app, not two; the app owner can grant Taha contributor access separately in the
Developer Console if needed. Do not share Atlassian credentials or API tokens.
Never commit secrets, tokens, or real network topology to this public repo.

## Backend contract
The existing TypeScript modules are pure computational code, not Forge APIs.
They are not mocks. Use them from the Forge backend resolver. Keep the existing
resolver handler and add definitions rather than overwriting other functions.
For the first synthetic demo, the following example belongs in the resolver
module located directly under forge-app/src (adjust relative imports otherwise):

```ts
import Resolver from '@forge/resolver';
import { analyzeMaintenance, validateInput, AnalysisError } from './engine/index';
import type { AnalyzeResponse } from './shared/types';

const resolver = new Resolver();

resolver.define('analyzeMaintenance', ({ payload }): AnalyzeResponse => {
  try {
    const input: unknown = payload?.input;
    validateInput(input);
    return { ok: true, result: analyzeMaintenance(input) };
  } catch (error) {
    if (error instanceof AnalysisError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    return { ok: false, error: {
      code: 'INTEGRATION_ERROR', message: 'Analysis unavailable'
    } };
  }
});
export const handler = resolver.getDefinitions();
```

This is only a read-only synthetic simulation endpoint, not an authorization
implementation. Before using real Jira records, follow the manifest's
permissions and verify the current invocation user's right to access each
relevant issue/service. Fetch authoritative versions server-side rather than
trusting client-supplied issue keys, timestamps, evidence and permissions.
For writes, recheck permissions, input versions and stale state, require user
confirmation, and distinguish a recommendation from a real approved change.

In Custom UI, call the named resolver using @forge/bridge:
```ts
import { invoke } from '@forge/bridge';
const response = await invoke('analyzeMaintenance', { input });
```
Use the shared AnalyzeInput/AnalyzeResponse types; show loading, failure, and
success states. The main UI must use the actual backend result, with mock mode
explicitly labeled, if used at all. Use ES2020 or later for BigInt operations
inside the engine; no BigInt is included in its JSON response.

## Additional modules (after the v1 resolver works)
```ts
import { analyzeMaintenance } from './engine/index';
import { buildGraphAnalysisInput } from './engine/graph';
import { evaluateVerificationDecision } from './engine/decision';
import { optimizeMaintenanceSchedule } from './engine/scheduler';

// validatedGraphInput: GraphMaintenanceInput
const input = buildGraphAnalysisInput(validatedGraphInput);
const analysis = analyzeMaintenance(input);
const decision = evaluateVerificationDecision(input, analyzeMaintenance);
const schedule = optimizeMaintenanceSchedule(input, analyzeMaintenance, {
  maxMovedJobs: 2,
  maxCandidates: 3000,
  objective: 'MIN_TOTAL_DELAY',
});
```
These are separate result shapes, not fields of AnalyzeResponse. Use separate
read-only resolver endpoints and typed error handling, or agree on a deliberate
contract extension. Follow GRAPH.md, DECISION.md and SCHEDULER.md in the engine
folder. Respect search budgets; stress test under the actual Forge runtime
limits before making the optimizer available to arbitrary user inputs.

## Acceptance checklist (test the actual Jira/Forge UI)
1. Actual installed app opens and invokes the backend using the shared demo
   fixture. Expected: CONFIRMED_OUTAGE; independent world 15 min, shared-ac world
   60 min; J102 moves from minute 30 to 105 (+75 min); evidence question E-001.
2. UI shows model-specific timelines, minimal witness jobs, failed paths, cost,
   missing/stale evidence and warnings. Do not show a safety guarantee.
3. The graph fixture generates topology worlds and reaches the actual engine.
4. Verification cost demo displays 750 TRY without verification versus modeled
   400 TRY or 1000 TRY depending on the verification outcome. No fabricated
   likelihoods or real-world prices.
5. Multi-job demo shows two jobs shifted by 10 minutes each (20 total), total
   illustrative cost 200; no plan is reported as safe if search is inconclusive.
6. Actual Jira issue retrieval and write (only after confirmation) work with
   authorized users. Store links/version evidence and reanalyze after changes.
7. JSM change request and verification workflow, Confluence evidence/report and
   Rovo explanation/action are real integrations, not placeholders. Use
   deterministic engine outputs for safety-critical calculations; LLMs only
   explain or assist. Teamwork Graph/MCP optional after core and eligibility
   checks. Record unavailable features honestly.
8. Test missing evidence, invalid input, stale versions, unauthorized users,
   permission failures, and a failed API request. Show actionable UI errors.
9. Run the standalone tests and GitHub Actions on each PR; finally verify Forge
   lint/build/deploy/install/smoke tests in a development environment.

## Local QA commands (PowerShell, repo root)
```powershell
node --test forge-app/src/engine/tests/engine.test.mjs forge-app/src/engine/tests/graph.test.mjs forge-app/src/engine/tests/decision.test.mjs forge-app/src/engine/tests/scheduler.test.mjs
npm.cmd exec --yes --package=typescript@5.9.3 -- tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler forge-app/src/engine/index.ts forge-app/src/engine/graph.ts forge-app/src/engine/decision.ts forge-app/src/engine/scheduler.ts
```

Engine CI validates the standalone modules, not the Forge build or deployment.
Run integration checks separately. Set up branch protection if desired only
after the new check is confirmed to run.

## Official documentation
- Forge resolver: https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/
- Forge contributors: https://developer.atlassian.com/platform/forge/contributors/
- GitHub workflow syntax: https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax
