# Task Pool

Live state of orcs orchestration. Updated as teams advance.

## Active

| Track ID | Title | Owner | Worktree branch | Status |
|---|---|---|---|---|
| temporal-worker_20260502 | Temporal-backed RunEngine in apps/worker | team-temporal | `<set on spawn>` | dispatched |
| docker-sandbox_20260502 | Docker-backed SandboxProvider | team-docker | `<set on spawn>` | dispatched |
| better-auth_20260502 | Better Auth-backed AuthProvider | team-auth | `<set on spawn>` | dispatched |
| mcp-tool-provider_20260502 | MCP-backed ToolProvider | team-mcp | `<set on spawn>` | dispatched |

## Queued

| Track ID | Title | Blocked by |
|---|---|---|
| mission-lifecycle-smoke_20260502 | End-to-end mission lifecycle smoke test | all 4 active tracks |

## Completed

| Track ID | Title | Closed |
|---|---|---|
| repo-skeleton_20260502 | Repo Skeleton + Sacred Interfaces + Core Primitives | 2026-05-02 |

## Coordination Rules

- Teams work in isolated git worktrees; no shared file writes during execution.
- Teams MUST NOT modify: `conductor/tracks.md`, `conductor/index.md`, `conductor/task-pool.md`, `LICENSE` — coordinator owns those.
- Teams MAY modify: their track's `conductor/tracks/<id>/` directory; their owned package(s); root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json` if necessary.
- Teams self-verify via `pnpm verify` before committing.
- Each team uses Conventional Commits with scope matching their package.
- On completion: team reports commits, test counts, deviations, open issues.
- Coordinator merges worktree branches sequentially, resolving lockfile/dependency conflicts.

## Architecture Snapshot

The 8 sacred provider interfaces live in `packages/core/src/providers/`. Each track lights up one:

| Provider | Owner Track | Status |
|---|---|---|
| RunEngine | temporal-worker | active |
| SandboxProvider | docker-sandbox | active |
| AgentAdapter | (later track) | queued |
| ToolProvider | mcp-tool-provider | active |
| AuthProvider | better-auth | active |
| BillingProvider | (cloud only) | deferred |
| StorageProvider | (later track — MinIO/S3) | queued |
| TelemetryProvider | (later track — OTel collector) | queued |
