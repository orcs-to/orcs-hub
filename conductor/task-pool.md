# Task Pool

Live state of orcs orchestration. Updated as teams advance.

## Active

_(none — all 4 parallel teams completed and integrated)_

## Queued

| Track ID | Title | Blocked by |
|---|---|---|
| mission-lifecycle-smoke_20260502 | End-to-end mission lifecycle smoke test | (unblocked — ready to dispatch) |

## Completed

| Track ID | Title | Closed | Tests |
|---|---|---|---|
| repo-skeleton_20260502 | Repo Skeleton + Sacred Interfaces + Core Primitives | 2026-05-02 | 90 |
| docker-sandbox_20260502 | Docker-backed SandboxProvider | 2026-05-02 | 11 |
| mcp-tool-provider_20260502 | MCP-backed ToolProvider | 2026-05-02 | 18 |
| temporal-worker_20260502 | Temporal-backed RunEngine | 2026-05-02 | 11 (+1 gated) |
| better-auth_20260502 | Better Auth-backed AuthProvider | 2026-05-02 | 19 (+ 4 api) |

## Architecture Snapshot

| Provider | Owner Track | Status | Real impl |
|---|---|---|---|
| RunEngine | temporal-worker_20260502 | shipped | `TemporalRunEngine` in `apps/worker` |
| SandboxProvider | docker-sandbox_20260502 | shipped | `DockerSandboxProvider` in `packages/adapters/docker` |
| AgentAdapter | (next track candidate) | not yet | `NoopAgentAdapter` placeholder |
| ToolProvider | mcp-tool-provider_20260502 | shipped | `McpToolProvider` in `packages/adapters/mcp` |
| AuthProvider | better-auth_20260502 | shipped | `BetterAuthProvider` in `packages/auth` |
| BillingProvider | (cloud only) | deferred | `NoopBillingProvider` |
| StorageProvider | (later track — MinIO/S3) | not yet | `MemoryStorageProvider` placeholder |
| TelemetryProvider | (later track — OTel collector) | not yet | `StdoutTelemetryProvider` |

## Integration Receipt

- Cold-cache `pnpm install && pnpm verify`: **32/32 tasks green** in 31.5s
- Tests across the integrated tree: **149+ passing** (71 core / 19 db / 19 auth / 4 api / 18 mcp / 11 docker / 11+1 temporal / 2 cli)
- All 4 worktree branches merged into `main` with isolated lockfile-only conflicts (resolved by regenerating)
- Conductor state synchronized: `tracks.md` and `index.md` reflect 5 closed tracks
