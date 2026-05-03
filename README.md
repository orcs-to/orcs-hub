<div align="center">

# orcs

**Missions in. Receipts out.**

The open-source control plane for AI agents.

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](./.nvmrc)
[![pnpm](https://img.shields.io/badge/pnpm-9+-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![Conventional Commits](https://img.shields.io/badge/conventional%20commits-1.0.0-FE5196.svg)](https://www.conventionalcommits.org)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

</div>

---

## What is orcs

orcs is the open-source control plane for delegating, supervising, and auditing AI agent work. You hand the system a **Mission** — an objective with constraints, a budget, a definition-of-done, and an approval policy — it dispatches an **Orc** (a wrapped agent: Claude Code, Codex, OpenHands, an MCP tool-runner, a LangGraph workflow, a Mastra agent, or a human) to execute it inside a sandbox, pauses at risk-based **Checkpoints** for human approval, and produces a **Receipt** — the trust artifact: plan, actions, tool calls, files changed, artifacts, approvals, tests, evals, costs, risks, final answer.

The hard problem with agentic work isn't the AI interface. It's coordination under uncertainty: delegation, review, state, and trust. Agent frameworks give you execution. Workflow builders give you flows. Chat surfaces give you transcripts. None of them give you the Git/PR/CI equivalent for non-deterministic work. orcs does — and the same codebase runs locally as a self-hosted control plane (`npx @orcs-to/orcs summon --yes`) and powers the hosted SaaS without a rewrite.

## Quickstart

```bash
npx @orcs-to/orcs summon --yes
```

Brings up the entire stack — Postgres, Temporal, MinIO, Jaeger, web, api, worker — runs migrations, creates a default user, and opens the UI at <http://localhost:3000>.

Requires Docker. The CLI auto-detects whether it is running inside the orcs-hub workspace; if so it builds the `web/api/worker` images locally from this checkout, otherwise it pulls `ghcr.io/orcs-to/{web,api,worker}:0.1.0` (registry tags ship with the v0.1 release).

```bash
npx @orcs-to/orcs status         # health table for every container
npx @orcs-to/orcs down           # stop the stack (volumes preserved)
npx @orcs-to/orcs down --volumes # stop + wipe data
```

## Features

### Control plane

- **Missions** — objectives with budget, risk class, deadline, and approval policy
- **Checkpoints** — risk-based human approval gates; missions wait hours or days
- **Receipts** — append-only audit trail per mission run: plan, actions, tools, artifacts, approvals, costs
- **Web UI** — Next.js control surface; mission list, mission detail, approvals inbox
- **Hono API** — Zod-validated, OpenAPI-described, multi-tenant with Postgres Row-Level Security from day one
- **Better Auth** — sessions, orgs, memberships; WorkOS SSO adapter lands later

### Execution plane

- **Temporal-backed RunEngine** — durable mission lifecycle; workflows can park for days
- **Docker sandboxes** — isolated per-mission runtime; filesystem, env, secrets, network policy, TTL
- **Pluggable agent adapters** — `AgentAdapter` is a sacred interface; one adapter per vendor

### Integration plane

- **MCP** — orcs is an MCP client and can expose itself as an MCP server
- **GitHub** — webhook ingestion of issues into missions; PRs as receipt artifacts
- **OpenTelemetry** — GenAI semantic conventions; traces ship to Jaeger locally or any OTLP collector
- **MinIO / S3** — artifact and receipt storage; swappable per deployment

## Architecture

Three planes connected through eight sacred interfaces. OSS and Cloud differ only in which adapter is wired in behind each interface — never in the business logic above them.

```
+-------------------------------------------------------------+
| CONTROL PLANE                                               |
|  Web UI (Next.js)  ·  API (Hono)  ·  Auth  ·  Orgs          |
|  Missions  ·  Policies  ·  Receipts                         |
+-------------------------------------------------------------+
                          |
                          v
+-------------------------------------------------------------+
| EXECUTION PLANE                                             |
|  Workers  ·  Temporal workflows  ·  Sandboxes               |
|  Tool calls  ·  Agent adapters                              |
+-------------------------------------------------------------+
                          |
                          v
+-------------------------------------------------------------+
| INTEGRATION PLANE                                           |
|  MCP  ·  GitHub  ·  Linear  ·  Slack                        |
|  Codex  ·  Claude Code / Claude Agent SDK                   |
|  OpenAI Agents SDK  ·  LangGraph  ·  CrewAI  ·  Mastra      |
+-------------------------------------------------------------+
```

### Sacred interfaces

These contracts are versioned carefully and broken only by major version bumps.

| Interface           | OSS implementation                          | Cloud implementation                        |
|---------------------|---------------------------------------------|---------------------------------------------|
| `RunEngine`         | Temporal local (self-hosted server)         | Temporal Cloud                              |
| `SandboxProvider`   | `DockerSandboxProvider`                     | `E2BSandboxProvider` (Firecracker later)    |
| `AgentAdapter`      | Claude Code, Codex, OpenHands, MCP, A2A     | Same — adapters are portable                |
| `ToolProvider`      | MCP client + builtin tools                  | Same                                        |
| `AuthProvider`      | Better Auth (local DB)                      | Better Auth + WorkOS for SSO                |
| `StorageProvider`   | MinIO                                       | S3 / Cloudflare R2                          |
| `BillingProvider`   | NoOpBillingProvider                         | StripeBillingProvider                       |
| `TelemetryProvider` | OTel → local stdout / Jaeger                | OTel → hosted backend                       |

See [`conductor/tech-stack.md`](./conductor/tech-stack.md) for the full architecture.

## Configuration

orcs is configured by environment variables. All variables are namespaced `ORCS_*` (server) or `NEXT_PUBLIC_*` (web).

| Variable                    | Default                                              | Description                                                                 |
|-----------------------------|------------------------------------------------------|-----------------------------------------------------------------------------|
| `ORCS_DATABASE_URL`         | `postgres://orcs:orcs@localhost:5432/orcs`           | Postgres connection string. Required by `apps/api` and `apps/worker`.       |
| `ORCS_TEMPORAL_ADDRESS`     | `127.0.0.1:7233`                                     | Temporal frontend address.                                                  |
| `ORCS_TEMPORAL_NAMESPACE`   | `default`                                            | Temporal namespace.                                                         |
| `ORCS_TASK_QUEUE`           | `orcs-missions`                                      | Worker task queue.                                                          |
| `PORT`                      | `3001`                                               | API HTTP port.                                                              |
| `WEB_ORIGIN`                | `http://localhost:3000`                              | CORS allow-list for the API.                                                |
| `NEXT_PUBLIC_USE_MOCK_API`  | `1`                                                  | Web app uses `MockApiClient` when `1`; `0` switches to live `FetchApiClient`. |
| `NEXT_PUBLIC_API_URL`       | `http://localhost:3001`                              | API base URL the web app talks to.                                          |
| `ORCS_SKIP_DB_INTEGRATION`  | unset                                                | Set to `1` to skip Postgres integration tests in CI without Docker.         |
| `ORCS_SKIP_AUTH_INTEGRATION`| unset                                                | Set to `1` to skip Better Auth integration tests.                           |
| `ORCS_SKIP_API_INTEGRATION` | unset                                                | Set to `1` to skip live API integration tests.                              |

The summon CLI bakes sensible defaults into the generated Docker Compose file; you do not need to set anything to run the local stack.

## Adapters

Each adapter implements one or more sacred interfaces. They are independently versioned npm packages.

| Package                                    | Interface           | Description                                                              |
|--------------------------------------------|---------------------|--------------------------------------------------------------------------|
| [`@orcs-to/adapter-claude-code`](./packages/adapters/claude-code)         | `AgentAdapter`      | Claude Agent SDK-backed orc                                              |
| [`@orcs-to/adapter-openrouter`](./packages/adapters/openrouter)           | `AgentAdapter`      | OpenAI-compatible streaming via OpenRouter (tool calls, reasoning models)|
| [`@orcs-to/adapter-mcp`](./packages/adapters/mcp)                         | `ToolProvider`      | MCP client tool surface                                                  |
| [`@orcs-to/adapter-github`](./packages/adapters/github)                   | integration         | GitHub webhook ingestion + Octokit-backed outbound helpers               |
| [`@orcs-to/adapter-docker`](./packages/adapters/docker)                   | `SandboxProvider`   | Local Docker sandbox runtime                                             |
| [`@orcs-to/adapter-storage-minio`](./packages/adapters/storage-minio)     | `StorageProvider`   | MinIO/S3 artifact + receipt storage                                      |
| [`@orcs-to/adapter-telemetry-otel`](./packages/adapters/telemetry-otel)   | `TelemetryProvider` | OTLP (HTTP/gRPC) exporter for spans, events, metrics                     |

## Development

### Monorepo layout

```
orcs-hub/
  apps/
    web/          # Next.js control plane UI
    api/          # Hono API
    worker/       # Temporal worker (RunEngine + workflows + activities)
    cli/          # npx @orcs-to/orcs

  packages/
    core/         # Mission, Orc, Receipt primitives + sacred provider interfaces
    db/           # Drizzle schema + RLS policies
    sdk/          # Public TypeScript SDK
    auth/         # AuthProvider implementations (Better Auth)
    policy/       # Approvals, permissions, budgets
    telemetry/    # OpenTelemetry helpers
    ui/           # Shared UI components
    config/       # Shared env/config
    adapters/     # MCP, GitHub, Codex, Claude Agent, Docker, MinIO, OTel, ...

  conductor/      # Product, tech stack, workflow, tracks (project memory)
  scripts/        # License header tooling, etc.
```

### Local development

```bash
pnpm install
pnpm verify   # typecheck + lint + test
```

### Run the web app against the live API

```bash
# 1. boot the api on :3001 (CORS allows http://localhost:3000 by default)
pnpm --filter @orcs-to/api dev

# 2. boot the web on :3000 with mocks turned off
NEXT_PUBLIC_USE_MOCK_API=0 pnpm --filter @orcs-to/web dev

# 3. open http://localhost:3000
```

The `FetchApiClient` reads its session token from `localStorage` under `orcs.sessionToken`. Until the browser auth track lands, set it from the devtools console:

```js
localStorage.setItem("orcs.sessionToken", "<token>");
```

### Useful scripts

```bash
pnpm build              # turbo run build
pnpm test               # turbo run test
pnpm lint               # biome check .
pnpm format             # biome format --write .
pnpm typecheck          # turbo run typecheck
pnpm headers:check      # verify SPDX headers on every TS source file
pnpm headers:fix        # add missing SPDX headers
pnpm changeset          # author a changeset for the next release
```

## Documentation

- [Product](./conductor/product.md) — what orcs is, who it's for, primitives, positioning
- [Product guidelines](./conductor/product-guidelines.md) — voice, vocabulary, design principles
- [Tech stack](./conductor/tech-stack.md) — three planes, sacred interfaces, repo layout
- [Workflow](./conductor/workflow.md) — TDD policy, commits, review, verification checkpoints
- [Style guide](./conductor/code_styleguides/typescript.md)

## Contributing

We use Conventional Commits, Changesets for releases, and a TDD policy that scales with risk class. See [CONTRIBUTING.md](./CONTRIBUTING.md) for the full PR process and how to add an adapter.

By participating in this project you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md).

## Security

We take agent-specific risk classes — prompt injection, tool abuse, excessive agency, memory poisoning, identity/privilege abuse — seriously by design. To report a vulnerability, see [SECURITY.md](./SECURITY.md). **Please do not open public issues for security reports.**

## Governance

orcs follows a maintainer-led governance model documented in [GOVERNANCE.md](./GOVERNANCE.md). Architecture decisions live as Conductor tracks under [`conductor/tracks/`](./conductor/tracks).

## License

[Apache-2.0](./LICENSE) © orcs contributors
