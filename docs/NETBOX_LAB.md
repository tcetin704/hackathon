# NetBox lab on Windows

The lab creates a temporary NetBox instance and a fictional Ankara–Istanbul service.
It uses the actual NetBox REST API over HTTPS with a short-lived read-only token.
It never needs an operator account, a real network or credentials from the user.

## Run in PowerShell

Start Docker Desktop in Linux container mode. Use Docker Compose v2 and Node 24.5+
in the repository root on the branch containing this lab.

```powershell
docker info --format '{{.OSType}}'
docker compose version
node forge-app/tools/netbox-lab/run.mjs
```

The first command should print linux. Allow several minutes for the first run.
The script creates an isolated Compose project containing NetBox, PostgreSQL,
Valkey and a loopback-only HTTPS proxy. It trusts the lab CA only within its
own Node process. The Python scripts only seed and change the disposable
inventory. The export client uses GET requests only.

The runner checks 5 devices, 12 interfaces and 6 cables on both reads. It
verifies two changed cable records, a required reanalysis and the outage
times below. It saves two synthetic files under a new routeguard-lab-* folder
and removes the temporary containers and volumes. If the process is forcibly
interrupted, use the printed rgdemo-* name to identify that project in Docker
Desktop before removing it.

## Demonstrate in a test Jira site

After the branch is deployed, open CutWitness → Maintenance planner → Open local
NetBox export. Use the endpoint and shared-risk group labels printed by the
runner for each file. In the [verified run](https://github.com/tcetin704/hackathon/actions/runs/50607969781)
the endpoints are Device 1 and Device 5. Select shared-risk groups, not individual
cables. The group aliases are assigned separately in each export.

| File | J101 | J102 | J103 | Original | Plan A | Plan B |
|---|---|---|---|---:|---:|---:|
| lab-independent.routeguard.json | group-1 | group-2 | group-3 | 15 min | 0 min | 0 min |
| lab-shared.routeguard.json | group-1 | group-3 | group-2 | 60 min | 45 min | 0 min |

After selecting the resources, review the lab topology and check the coverage
box. Leave demand at 7,000 Mbps and the hypothetical per-cable capacity at
10,000 Mbps. Select Compare plans. Plan A postpones J102 by 30 minutes and
Plan B by 75. The shared case changes A1 and C1 to reflect a shared physical
dependency. The three logical routes remain present.

The [NetBox lab workflow](../.github/workflows/netbox-lab.yml) also publishes
the two synthetic files as a routeguard-lab artifact for one day. If a snapshot
is older than 60 minutes, run the lab again for a fresh SLA estimate. Do not
change timestamps to bypass freshness checks.

This verifies inventory ingestion and the planner calculations. It does not
test a deployed Jira site, measure real traffic or authorize maintenance.
See [the planner guide](NETWORK_PLANNING.md) for scenario controls and limits.
