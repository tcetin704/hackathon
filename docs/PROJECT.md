# Project and parallel development

**Project:** CutRoute (originally CutWitness + RouteGuard) — Evidence-Driven Network Maintenance Planning
**Category:** Apps for Specialized Industries / Telecommunications
**Repository:** https://github.com/tcetin704/hackathon

The product evaluates concurrent network maintenance in a bounded set of possible physical topologies, identifies minimum outage-causing change sets, recommends rechecked schedule changes and suggests verification of stale or conflicting evidence. It integrates the decision into Jira and related Atlassian workflows.

## Ownership

- Taha (feature/network-engine): pure TypeScript engine under `forge-app/src/engine/`, tests, network model, SRLG, uncertainty, minimal witness, schedule search, verification questions.
- Zeynep (feature/forge-app): single Forge app manifest, resolver, Jira/JSM, React UI, KVS, Confluence, Rovo, and Teamwork Graph/MCP if accessible in time; actual integrations and install testing.
- Shared: `forge-app/src/shared/types.ts`, `fixtures/`, and `docs/CONTRACT.md`. Modify only by joint approval. During development, the UI's mock provider uses the contract and demo input/output in fixtures. Replace it with the real engine when available.

## Working rules

Both developers branch from the same initial commit. No direct pushes to main after bootstrap. Separate progress files; PR and review before merging; sync main into each branch without discarding local work. Never commit passwords, tokens, real customer data or live network topology. Forge app must have one shared app registration; only Zeynep creates that registration and adds Taha as contributor.

The core is a bounded simulation, not a live-network controller or authoritative approval system. No claim of overall superiority to Cisco Crosswork or world-first/patent novelty.

## Paths

- `forge-app/src/engine/` — Taha
- `forge-app/src/shared/` — joint contract
- `forge-app/src/index.ts`, `forge-app/src/integrations/`, `forge-app/src/storage/`, `forge-app/static/frontend/`, `forge-app/manifest.yml`, and Forge root dependencies — Zeynep
- `docs/progress-taha.md`, `docs/progress-zeynep.md` — respective owner

**Important:** When creating the Forge scaffold, generate it in a temporary folder then copy only your owned files. Do not replace this shared directory or the engine directory. The package/test configuration will be coordinated without overwriting other developer files.
