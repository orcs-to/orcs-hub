# Task Pool

Live state of orcs orchestration. Updated as teams advance.

## Active

_(none — wave 2 fully closed)_

## Queued

_(empty — next wave to be selected)_

Recommended candidates for the next parallel batch:
- **storage-minio** — real `StorageProvider` against MinIO (OSS) / S3 (Cloud)
- **telemetry-otel** — real `TelemetryProvider` exporting to OTel collector
- **policy-engine** — real `packages/policy` with rule DSL replacing the coarse role check
- **agent-adapter-codex** — second `AgentAdapter` wrapping OpenAI Codex
- **api-real-fetch-client** — wire `apps/web` to live `apps/api` (the Mock client gets a Fetch sibling)
- **cli-summon** — implement `npx @orcs-to/orcs summon --yes` to stand up the full local stack via docker-compose
- **billing-stripe** — real `BillingProvider` for Cloud (not OSS)

Closest to v0.1 cloud-ready: storage-minio + telemetry-otel + cli-summon.

## Completed

| Wave | Track ID | Title | Closed | Tests |
|---|---|---|---|---|
| 1 | repo-skeleton_20260502 | Repo Skeleton + Sacred Interfaces + Core Primitives | 2026-05-02 | 90 |
| 1 | docker-sandbox_20260502 | Docker-backed SandboxProvider | 2026-05-02 | 11 |
| 1 | mcp-tool-provider_20260502 | MCP-backed ToolProvider | 2026-05-02 | 18 |
| 1 | temporal-worker_20260502 | Temporal-backed RunEngine | 2026-05-02 | 11 (+1 gated) |
| 1 | better-auth_20260502 | Better Auth-backed AuthProvider | 2026-05-02 | 19 (+ 4 api) |
| 1 | mission-lifecycle-smoke_20260502 | End-to-end mission lifecycle smoke test | 2026-05-02 | 14 (+1 gated) |
| 2 | agent-adapter-claude-code_20260502 | Claude Agent SDK-backed AgentAdapter | 2026-05-02 | 25 (+1 gated) |
| 2 | github-adapter_20260502 | GitHub adapter + webhook route | 2026-05-02 | 11 |
| 2 | api-mission-routes_20260502 | apps/api mission CRUD + checkpoint approval | 2026-05-02 | 18 (+9 gated) |
| 2 | web-control-plane_20260502 | apps/web 5-view control plane UI | 2026-05-02 | 5 |

## Architecture Snapshot (post Wave 2)

| Provider | Status | Real impl |
|---|---|---|
| RunEngine | ✅ shipped | `TemporalRunEngine` in `apps/worker` |
| SandboxProvider | ✅ shipped | `DockerSandboxProvider` in `packages/adapters/docker` |
| AgentAdapter | ✅ shipped | `ClaudeCodeAgentAdapter` in `packages/adapters/claude-code` |
| ToolProvider | ✅ shipped | `McpToolProvider` in `packages/adapters/mcp` |
| AuthProvider | ✅ shipped | `BetterAuthProvider` in `packages/auth` |
| BillingProvider | (cloud only) | `NoopBillingProvider` |
| StorageProvider | ⏸ next wave | `MemoryStorageProvider` placeholder |
| TelemetryProvider | ⏸ next wave | `StdoutTelemetryProvider` |

## v0.1 Killer Demo Status

**"GitHub issue → orc → sandbox → PR → tests → human approves → receipt"**

- ✅ GitHub issue → Mission row (`@orcs-to/adapter-github` + `apps/api/src/routes/webhooks-github.ts`)
- ✅ Mission dispatch (`POST /missions/:id/start` → `TemporalRunEngine`)
- ✅ Workflow allocates sandbox (`DockerSandboxProvider`)
- ✅ Workflow runs Claude as the worker (`ClaudeCodeAgentAdapter`)
- ✅ Tools available via MCP (`McpToolProvider`)
- ✅ Checkpoint at risky steps; signal-driven resume (proven in wave-1 e2e smoke)
- ✅ Approval routes (`POST /checkpoints/:id/approve|reject`)
- ✅ Receipt persisted and queryable (`GET /missions/:id/receipt`)
- ✅ Web UI for operators (5 views, mock-API mode for v0)
- ⏸ Real PR creation back to GitHub (helpers exist; needs receipt-time wiring)
- ⏸ Storage of artifacts (still in-memory; MinIO track queued)
- ⏸ Telemetry to OTel (still stdout; OTel track queued)
- ⏸ Web → live API (Mock client only; FetchApiClient stub waiting)

## Wave 2 Receipt

- 5 parallel teams (claude, github, api, web v1, web v2 retry)
- Cold-cache `pnpm verify`: **40/40 tasks green** (Docker-dependent suites skipped — Docker Desktop down on this machine)
- 230+ tests across the integrated tree
- 5 of 8 sacred providers now have real implementations
- API surface: 12+ routes, OpenAPI at `/openapi.json`, Scalar docs at `/docs`
- Web surface: 5 views with mock data, ready for live API wiring

### Issues encountered & resolved
- 3 of 4 wave-2 agents crashed before per-task commits; coordinator salvaged WIP from worktrees and merged.
- `apps/api/src/app.ts` + `package.json` had two-way conflicts; hand-merged so github webhook + mission routes coexist.
- team-web v1 wrote no source — respawned with tighter prompt; v2 succeeded.
- Docker Desktop went down mid-integration; surfaced gaps in skip flags. Unified `ORCS_SKIP_API_INTEGRATION` to also honor `ORCS_SKIP_DB_INTEGRATION`. All Docker-dependent suites now skip cleanly via `turbo.json` env passthrough.
