# Task Pool

Live state of orcs orchestration. Updated as teams advance.

## Active

_(none — wave 3 fully closed; v0 surface architecturally complete)_

## Queued

_(empty — propose next direction)_

Recommended candidates for the next parallel batch:
- **claude-code-bootstrap** — wire `ClaudeCodeAgentAdapter` into `apps/worker` activity layer (currently still `NoopAgentAdapter`)
- **otel-bootstrap** — swap `apps/worker/src/index.ts` and `apps/api` to wire `OtelTelemetryProvider` when `OTEL_EXPORTER_OTLP_ENDPOINT` is set
- **storage-bootstrap** — same swap for `MinioStorageProvider` based on env
- **listing-routes** — `apps/api` GET routes for clans/orcs/receipts/approvals/run-events that the web fixtures fall back to
- **github-pr-from-receipt** — wire receipt-time PR creation back to GitHub (helpers exist; needs workflow activity)
- **bake-and-publish-images** — CI workflow to build + push `ghcr.io/orcs-to/{web,api,worker}:0.1.0` so `summon` registry-pull path works
- **policy-engine** — real `packages/policy` with rule DSL replacing the coarse role check
- **agent-adapter-codex** — second `AgentAdapter` wrapping OpenAI Codex (proves the abstraction across vendors)
- **billing-stripe** — real `BillingProvider` for Cloud (only Storage and Billing remain on no-ops)

The bootstrap tracks (claude-code, otel, storage) are the lightest and finalize the v0 surface end-to-end.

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
| 3 | storage-minio_20260502 | MinIO/S3 StorageProvider | 2026-05-02 | 1 (+9 gated) |
| 3 | telemetry-otel_20260502 | OpenTelemetry TelemetryProvider | 2026-05-02 | 17 (+2 gated) |
| 3 | cli-summon_20260502 | orcs summon — full local stack | 2026-05-02 | 28 |
| 3 | api-real-fetch-client_20260502 | Web→API FetchApiClient + CORS | 2026-05-02 | 12 |

## Architecture Snapshot (post Wave 3)

| Provider | Status | Real impl |
|---|---|---|
| RunEngine | ✅ shipped | `TemporalRunEngine` in `apps/worker` |
| SandboxProvider | ✅ shipped | `DockerSandboxProvider` in `packages/adapters/docker` |
| AgentAdapter | ✅ shipped | `ClaudeCodeAgentAdapter` in `packages/adapters/claude-code` |
| ToolProvider | ✅ shipped | `McpToolProvider` in `packages/adapters/mcp` |
| AuthProvider | ✅ shipped | `BetterAuthProvider` in `packages/auth` |
| StorageProvider | ✅ shipped | `MinioStorageProvider` in `packages/adapters/storage-minio` |
| TelemetryProvider | ✅ shipped | `OtelTelemetryProvider` in `packages/adapters/telemetry-otel` |
| BillingProvider | (cloud only — deferred) | `NoopBillingProvider` |

**7 of 8 sacred provider implementations shipped.** Only Billing remains a no-op (cloud-only concern, not blocking OSS v0).

## v0.1 Killer Demo Status

**"GitHub issue → orc → sandbox → PR → tests → human approves → receipt"**

- ✅ GitHub issue → Mission row (`@orcs-to/adapter-github` + `apps/api/src/routes/webhooks-github.ts`)
- ✅ Mission dispatch (`POST /missions/:id/start` → `TemporalRunEngine`)
- ✅ Workflow allocates sandbox (`DockerSandboxProvider`)
- ✅ Tools available via MCP (`McpToolProvider`)
- ✅ Checkpoint at risky steps; signal-driven resume (proven in wave-1 e2e smoke)
- ✅ Approval routes (`POST /checkpoints/:id/approve|reject`)
- ✅ Receipt persisted and queryable (`GET /missions/:id/receipt`)
- ✅ Web UI for operators (5 views, mock-API + live Fetch client)
- ✅ Real artifact storage (`MinioStorageProvider`)
- ✅ Real OTel traces/metrics (`OtelTelemetryProvider`)
- ✅ One-command local stack (`npx @orcs-to/orcs summon --yes`)
- ⏸ `ClaudeCodeAgentAdapter` wired into `apps/worker` activity layer (still `NoopAgentAdapter` default)
- ⏸ `MinioStorageProvider`/`OtelTelemetryProvider` wired in worker bootstrap (env-driven swap)
- ⏸ Receipt-time PR creation back to GitHub (helpers exist; needs activity wiring)
- ⏸ Listing routes for clans/orcs/receipts/approvals/run-events (UI currently falls back to fixtures)
- ⏸ Published Docker images (`ghcr.io/orcs-to/{web,api,worker}:0.1.0` registry tags don't exist yet)

## Wave 3 Receipt

- 4 parallel teams (storage, otel, cli, fetch); 1 retry needed (cli's branch ref was cleaned up by the worktree runtime, but commits persisted via shared `.git` object store and reached `main` transitively through team-fetch's merge ancestry)
- Cold-cache `pnpm verify`: **44/44 tasks green** in 26s (Docker-dependent integration suites skipped — Docker Desktop down on this machine)
- ~290+ tests across the integrated tree
- 7 of 8 sacred providers shipped
- One-command local stack via `npx @orcs-to/orcs summon --yes`
- Web ↔ API wired with msw-tested FetchApiClient + CORS

### Issues encountered & resolved
- team-cli's worktree+branch ref vanished mid-merge; commits had already persisted in the shared `.git` object DB and were reachable via team-fetch's merge ancestry. Retry agent confirmed work intact on `main` without needing to re-do anything.
- Conflicts: `pnpm-lock.yaml` (every team — mechanical regen), `turbo.json` env array (auto-merged cleanly), `README.md` (cli + fetch — auto-merged cleanly via different sections).
- No code-level conflicts despite 4 teams modifying `apps/*` and `packages/adapters/*` simultaneously.

## Three-Wave Aggregate

| Metric | Value |
|---|---|
| Tracks closed | 14 |
| Parallel teams dispatched | 13 |
| Retries needed | 2 (web v1 → v2; cli v1 → v2 confirm) |
| Cold-cache `pnpm verify` | 44/44 tasks, ~26s |
| Test suites integrated | 290+ tests |
| Sacred providers shipped | 7 of 8 |
| Packages in monorepo | 17 |
| Apps in monorepo | 4 (web, api, worker, cli) |
