# Architecture and data flow

## Application structure

```mermaid
flowchart TB
    U["Network planner / CAB reviewer"] --> UI["Jira issue panel — Forge Custom UI"]
    UI --> LOCAL["Browser-local model: graph, capacity, timeline, optimizer"]
    F["Built-in synthetic and historical fixtures / manual NetBox JSON"] --> LOCAL
    LOCAL --> VIEW["Model results and USD / SLA estimates"]
    UI --> B["Forge bridge / resolvers"]
    R["Rovo agent / MCP tools — read only"] --> B
    B --> AUTH["Trusted issue context, revision and permission checks"]
    AUTH --> ENGINE["Deterministic server engine — mapped synthetic records"]
    AUTH --> J["Jira — authenticated user"]
    AUTH --> G["Teamwork Graph — coordination context"]
    AUTH --> A["Assets — read-only inventory evidence"]
    AUTH --> K["Forge KVS — configuration / history / scoped attempt records"]
    K --> Q["Async Events queue / audit worker"]
    Q --> K
    ENGINE --> P["Fresh action plan + fingerprint"]
    P --> HUMAN["Human confirmation + explicit development sandbox allowlist"]
    HUMAN --> J
    HUMAN --> S["JSM verification request"]
    HUMAN --> C["Confluence model report"]
```

## Two separate data paths

```mermaid
flowchart LR
    subgraph L["Local practice and planning"]
      I["Fixtures / imported JSON"] --> V["Validate model"]
      V --> E["Event intervals / reachability / flow / witnesses"]
      E --> O["Bounded schedule search"]
      O --> X["Recheck and compare timeline / cost"]
    end
    subgraph S["Configured Atlassian workflow"]
      W["Current Jira work item"] --> M["Read configured tasks as user"]
      M --> N["Fresh model and evidence result"]
      N --> D["Review specific proposed action"]
      D --> T["Sandbox / permission / freshness / confirmation checks"]
      T --> Y["Allowed Jira / JSM / Confluence action"]
      T --> Z["Denied / stale / unknown: stop; inspect"]
    end
    X -. "Can inform human review; no local plan sent to server action" .-> D
```

NetBox import stays in local comparison memory. The existing expanded planner opens a separate sample; the proposed patch passes only the custom editor model and display state through the Atlassian modal bridge, not imported NetBox files. Do not enter real confidential data. The configured model uses Jira records with synthetic topology, not live telemetry. Product calls depend on user's access. KVS stores revisioned configuration/history and minimized scoped claim/outcome metadata. No external write in production configured mode. Graph relationships establish work coordination, not physical topology.
