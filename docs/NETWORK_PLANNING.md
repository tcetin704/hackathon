# Maintenance planner • V9–V12

Open a Jira issue and select the CutWitness issue panel in the installed build.
The planner works with the built-in example immediately. No NetBox account or
Jira edits are needed to try it. It runs locally inside Forge Custom UI.
The existing resolver-based V5–V8 demo remains separate.

## Judge walkthrough

1. Keep **Synthetic demo**, 7,000 Mbps demand and 10,000 Mbps per cable.
   Press **Compare plans**. The three jobs start at minutes 0, 30 and 45.
   A delays J102 by 30 minutes. B delays it by 75 minutes.
2. Compare peak outage durations across the shared-duct and independent worlds.
   Original, A and B show 60, 45 and 0 minutes. The assumed service credits
   are TRY 5,000, 3,500 and 0. These are example numbers, not customer data.
3. Select each schedule and topology. Play, scrub or click an interval to see
   the active jobs, surviving routes, cable flows and SLA impact. All timelines
   share the same 240-minute clock. Times use half-open intervals.
4. Set demand to 15,000 Mbps and enable **Count overloaded minutes** under
   SLA assumptions. Compare again. B maintains connectivity but can be
   overloaded for 105 minutes, exposing TRY 9,500 of illustrative credit.
5. Reset. Select nb-cable-3 as an additional fault from minute 45 for 15 minutes.
   B now loses all routes for 15 minutes in the worst modeled world.
6. Reset to return to the demo. No Jira update or operational approval occurs.

## V9 • Optional NetBox REST export

Use Node 24 with an authorized, read-only NetBox token and an HTTPS origin.
Run from the repository root on a computer with access to that server.
Use the same tag slug on every device, interface and cable in the service.
The script retrieves the three /api/dcim/ list endpoints, checks pagination
and tags, and never follows a redirect or a URL from a page. NetBox v2
tokens starting with nbt_ use Bearer. Legacy tokens use Token.
See https://netbox.readthedocs.io/en/stable/integrations/rest-api/ .

Windows PowerShell 5.1, replace the two example non-secret settings first:

```powershell
$env:NETBOX_URL = 'https://netbox.example.org'
$env:NETBOX_TAG = 'service-demo'
$secret = Read-Host 'Read-only NetBox token' -AsSecureString
try {
  $env:NETBOX_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
  node forge-app/tools/netbox-export.mjs
} finally {
  Remove-Item Env:NETBOX_TOKEN -ErrorAction SilentlyContinue
  $secret.Dispose()
}
```

Open the generated *.routeguard.json via **Open local NetBox export**.
Choose two endpoints and up to three maintenance resources. Optional jobs
can be left unused. The jobs and bandwidth are hypothetical. Only confirm
coverage after checking every relevant path and shared dependency.
Re-export to refresh. No automatic synchronization, credential storage,
remote Forge fetch or customer traffic collection is performed.

The adapter supports active devices, enabled interfaces and active direct
interface-to-interface cables. The limits are 500 devices, 4,000 interfaces,
1,000 cables, 512 KB export, 32 devices / 96 links after service scoping,
and 64 simple paths per world. Patch panels and multi-termination cables
are unsupported. Unsupported records can make coverage incomplete.
Pagination is not a transactional snapshot. Re-export after inventory changes.

Device names and physical group labels are replaced locally. IDs, connections
and timestamps remain sensitive. Do not publish or commit exports.
Only operator files are read in the browser. The planner sends no file to
Jira or a resolver. Files are untrusted simulations, not signed evidence.
The exporter assumes two RouteGuard cable custom fields for physical evidence:
routeguard_srlg_ids (non-empty string array) and routeguard_physical_verified_at
(ISO timestamp with timezone, at least as recent as last_updated).
Missing fields, expired coverage (60 min snapshot / 24 h physical evidence)
or unreviewed coverage suppress SLA estimates. The demo uses a fixed clock.

## V10–V12 • Interpretation

A static, single-service digital twin replays route availability and maximum
splittable flow at job/fault boundaries. It assumes equal residual capacity
per cable, no background reservations and instantaneous failover. Example
flows are not traffic measurements. No BGP, packet queuing or QoS simulation.
Large graphs use the per-link table for inspection. The operator can vary
bandwidth, add one common failure, and postpone each one-hour job independently
in two alternatives by 0–90 minutes in 15-minute steps.

Counted minutes equal outage plus optional overloaded minutes, without overlap.
Credit = min(remaining service cap, max(0, counted minutes - remaining allowance)
× service-wide rate). Customer outage minutes = outage × affected customers.
The policy assumes counted maintenance is eligible. No contract exclusions or
billing history are inferred. Each maximum is computed separately over worlds.
Results are conditional comparisons, not an optimizer or a maintenance approval.

## Verification

Run node --test forge-app/src/engine/tests/*.test.mjs from the repo root.
In forge-app/static/hello-world run npm ci, npm run build and node tests/smoke.mjs
with Chrome available (set CHROME_BIN if needed). The smoke test isolates the
Forge bridge and never contacts NetBox. Before recording, install the integrated
build in a test Jira site, run the walkthrough and verify the existing Jira flows.
