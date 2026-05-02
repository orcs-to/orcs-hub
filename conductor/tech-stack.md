# Tech Stack — orcs

## North-Star Stack

```
Language:        TypeScript
Runtime:         Node.js (LTS)
Monorepo:        pnpm workspaces + Turborepo
Web app:         Next.js 15 + React 19 + Tailwind + shadcn/ui
API:             Hono + Zod + OpenAPI
Database:        PostgreSQL
ORM:             Drizzle (SQL-like, TS-native, migration CLI)
Workflow engine: Temporal (TypeScript SDK)
Cache/queue:     None in v0 — Temporal owns durability/queueing
Sandbox (OSS):   Local Docker (DockerSandboxProvider)
Sandbox (Cloud): E2B (E2BSandboxProvider); Firecracker/K8s later
Object storage:  MinIO (OSS) → S3 / Cloudflare R2 (Cloud)
Auth:            Better Auth (TS-native; multi-tenancy, SSO, plugins)
Auth (ent):      WorkOS adapter for SAML/OIDC/SCIM
Billing:         Stripe (Cloud only; metering via internal usage_events)
Observability:   OpenTelemetry from day 1
Linter/format:   Biome (single tool, Rust-based, replaces ESLint+Prettier)
TS config:       strict: true, noUncheckedIndexedAccess, exactOptionalPropertyTypes
CLI framework:   oclif or Commander (decided at implementation)
Versioning:      Changesets (Conventional Commits → semver bumps + changelog)
Deploy (OSS):    Docker Compose, single-host (npx @orcs-to/orcs summon --yes)
Deploy (Cloud):  Containers (Fly.io / Render / ECS / K8s)
```

## Architecture: Three Planes

```
┌─────────────────────────────────────────────────────────────┐
│ CONTROL PLANE                                                │
│  Web UI (Next.js)  ·  API (Hono)  ·  Auth  ·  Orgs           │
│  Missions  ·  Policies  ·  Receipts                          │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ EXECUTION PLANE                                              │
│  Workers  ·  Temporal workflows  ·  Sandboxes                │
│  Tool calls  ·  Agent adapters                               │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│ INTEGRATION PLANE                                            │
│  MCP  ·  GitHub  ·  Linear  ·  Slack                         │
│  Codex  ·  Claude Code / Claude Agent SDK                    │
│  OpenAI Agents SDK  ·  LangGraph  ·  CrewAI  ·  Mastra       │
└─────────────────────────────────────────────────────────────┘
```

This separation is what prevents rewrite. The SaaS is the same containers, packages, mission model, and workers as OSS — only the adapter implementations behind the sacred interfaces differ.

## Repo Layout

```
orcs-hub/
  apps/
    web/                    # Next.js UI
    api/                    # Hono API server
    worker/                 # Temporal workers
    cli/                    # npx @orcs-to/orcs

  packages/
    core/                   # Mission, Orc, Clan, Skill, Receipt primitives
    db/                     # Drizzle schema + migrations
    auth/                   # Auth abstraction
    policy/                 # approvals, permissions, budgets
    telemetry/              # OpenTelemetry helpers
    sdk/                    # public TypeScript SDK
    ui/                     # shared UI components
    config/                 # shared env/config

    adapters/
      mcp/
      github/
      linear/
      slack/
      codex/
      claude-agent/
      openai-agents/
      langgraph/
      crewai/
      docker/
      e2b/
      temporal/

  infra/
    docker/
    compose.yml
    k8s/

  conductor/                # this directory
```

## Sacred Interfaces

These contracts are versioned carefully and broken only by major version bumps. OSS and Cloud differ only by which implementation is wired in.

| Interface | OSS impl | Cloud impl |
|-----------|----------|------------|
| `RunEngine` | Temporal local (self-hosted server) | Temporal Cloud |
| `SandboxProvider` | `DockerSandboxProvider` | `E2BSandboxProvider` (Firecracker later) |
| `AgentAdapter` | Claude Code, Codex, OpenHands, MCP, A2A | Same — adapters portable |
| `ToolProvider` | MCP client + builtin tools | Same |
| `AuthProvider` | Better Auth (local DB) | Better Auth + WorkOS for SSO |
| `StorageProvider` | MinIO | S3 / Cloudflare R2 |
| `BillingProvider` | NoOpBillingProvider | StripeBillingProvider |
| `TelemetryProvider` | OTel → local stdout/Jaeger | OTel → hosted backend |

## Database — Core Tables

All tenant-scoped tables include: `org_id`, `created_by`, `created_at`, `updated_at`. PostgreSQL Row-Level Security policies enforce tenancy at the DB layer (turn on from day 1, even on OSS).

```
users
organizations
memberships
agents              # registered orcs
clans
skills
missions
mission_runs        # one execution attempt of a mission
checkpoints
approvals
tools
tool_credentials
sandboxes
artifacts
receipts
audit_events
usage_events        # for billing + cost tracking
```

## Key Protocols

- **MCP** (Model Context Protocol) — tool/data access; orcs is an MCP client, can also expose itself as an MCP server
- **A2A** (Agent2Agent) — agent-to-agent interop across vendors
- **OpenTelemetry** — traces, metrics, logs; GenAI semantic conventions

## Mission Lifecycle (Temporal Workflow)

```
Mission created
  → plan
  → allocate sandbox
  → run agent
  → call tools
  → checkpoint if risky      (waits hours/days for approval)
  → wait for human approval
  → continue
  → produce receipt
  → close mission
```

The UI/API only **controls** missions. The worker **executes** them. Cloud scaling is "more workers, more sandboxes, more workflow capacity" — no rewrite.

## Telemetry Events (Minimum Set, v0)

Every mission emits, at minimum:

```
mission.created
mission.planned
sandbox.created
agent.started
tool.called
checkpoint.created
approval.received
artifact.created
mission.completed
receipt.created
```

Product-critical events go to Postgres (durable, queryable). Everything goes to OTel.

## What We Explicitly Avoid

- Supabase / Firebase as core backend — we need control over workers, sandboxes, traces, long-running jobs
- Serverless-only architecture — agent execution is long-running and stateful
- LangChain/LangGraph as core runtime — they are adapters, not foundations
- Python-first backend — Python via adapters only
- Visual node-canvas workflow builder — kills the "show only what must be decided" principle
- Microservices in v0 — monolith with clean module boundaries until proven otherwise
- Custom sandbox infra in v0 — abstract via `SandboxProvider`, use Docker/E2B
- Custom auth — Better Auth covers v0 needs
- Custom billing engine — Stripe + internal `usage_events` metering

## Versioning & Releases

- Conventional Commits → Changesets → semver bumps per package
- `@orcs-to/core`, `@orcs-to/sdk`, `@orcs-to/cli`, adapters all version independently
- `@orcs-to/orcs` is the meta-package the CLI calls (`npx @orcs-to/orcs summon`)
