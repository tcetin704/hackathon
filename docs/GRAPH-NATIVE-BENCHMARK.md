# Graph-native historical network benchmark

Run Node 24+ (native TypeScript stripping). Download the original SNDlib native ASCII files from https://sndlib.put.poznan.pl/networks.overview.action (Abilene and GEANT) into your working directory as abilene.txt and geant.txt; run `node <repo>/forge-app/scripts/benchmark-native.mjs abilene` and `node <repo>/forge-app/scripts/benchmark-native.mjs geant`. Run the deterministic targeted tests with `node forge-app/scripts/graph-native-regression.mjs` from the repository root.

Historical topology and scaled peak demand matrices, not live traffic, not observed maintenance logs. Abilene uses published preinstalled capacities. GEANT has zero preinstalled capacity in the source; this benchmark explicitly assigns one published 40,000 Mbps module per link as a hypothetical provisioned network. Individual directional demands are evaluated separately as single-commodity splittable flows, not simultaneously. No background reservations, unknown SRLG, actual routing, or guarantees. Twelve seeded synthetic schedules plus baseline, 180-minute horizon; maximum two positive shifts per plan. Baseline shortfall blocks scheduling. Independent Dinic max-flow oracle verifies each interval, connectivity and minimum-cardinality witnesses; all proposed plans rechecked. No plan means no feasible solution within the bounded search (or budget exhaustion), not a universal impossibility.

## Observed results on Node 24.24.0

```json
{
  "dataset": "abilene",
  "nodes": 12,
  "links": 15,
  "demands": 132,
  "schedules": 13,
  "legacyBaselineSupported": 132,
  "legacyBaselineRejected": 0,
  "legacyRejectionReasons": {},
  "cases": 1716,
  "successful": 1716,
  "capacityIntervals": 9240,
  "capacityMatches": 9240,
  "outageMatches": 1716,
  "witnessIntervals": 436,
  "witnessMatches": 436,
  "baselineFeasible": 100,
  "baselineInfeasible": 32,
  "insufficient": 0,
  "maintenanceOutageCases": 276,
  "maintenanceCapacityRiskCases": 796,
  "baselineFeasibleRiskCases": 412,
  "optimizer": {
    "tested": 412,
    "feasible": 65,
    "verified": 65,
    "noPlan": 347,
    "baselineBlocked": 384,
    "evidenceBlocked": 0,
    "totalDelayMin": 1590,
    "beforeRiskMinutes": 19680,
    "afterRiskMinutes": 18315
  },
  "failures": [],
  "elapsedMs": 11458.68748
}
{
  "dataset": "geant",
  "nodes": 22,
  "links": 36,
  "demands": 462,
  "schedules": 13,
  "legacyBaselineSupported": 0,
  "legacyBaselineRejected": 462,
  "legacyRejectionReasons": {
    "More than 64 routes; reduce topology scope.": 462
  },
  "cases": 6006,
  "successful": 6006,
  "capacityIntervals": 32340,
  "capacityMatches": 32340,
  "outageMatches": 6006,
  "witnessIntervals": 84,
  "witnessMatches": 84,
  "baselineFeasible": 458,
  "baselineInfeasible": 4,
  "insufficient": 0,
  "maintenanceOutageCases": 42,
  "maintenanceCapacityRiskCases": 133,
  "baselineFeasibleRiskCases": 85,
  "optimizer": {
    "tested": 85,
    "feasible": 44,
    "verified": 44,
    "noPlan": 41,
    "baselineBlocked": 48,
    "evidenceBlocked": 0,
    "totalDelayMin": 1935,
    "beforeRiskMinutes": 3090,
    "afterRiskMinutes": 1770
  },
  "failures": [],
  "elapsedMs": 7872.075165
}
```

Two JSON objects above are separate reports. The UI still uses bounded V1 route enumerations for its visualization and other risk features; the native engine is an independently callable API and is used for capacity-aware scheduling in advanced demo. Full dense-network UI and Forge deployment remain to be verified. Original production untouched.
