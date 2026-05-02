# Task Pool

Live state of orcs orchestration. Updated as teams advance.

## Active

_(none — wave 1 + smoke test fully closed)_

## Queued

_(empty — next wave to be selected)_

Recommended candidates for the next parallel batch:
- **agent-adapter-claude-code** — real `AgentAdapter` wrapping Claude Code CLI
- **agent-adapter-codex** — real `AgentAdapter` wrapping OpenAI Codex
- **storage-minio** — real `StorageProvider` against MinIO (OSS) / S3 (cloud)
- **telemetry-otel** — real `TelemetryProvider` exporting to OTel collector
- **policy-engine** — real `packages/policy` with rule DSL replacing the coarse role check
- **github-adapter** — GitHub issue/PR integration (so missions can originate from issues)
- **api-mission-routes** — `apps/api` routes for mission CRUD + checkpoint approval
- **web-control-plane** — `apps/web` mission list + detail + receipt views

Closest to v0.1 killer demo: agent-adapter-claude-code + github-adapter + api-mission-routes + web-control-plane (those four light up the "GitHub issue → orc → PR → approval → receipt" path).

## Completed

| Track ID | Title | Closed | Tests |
|---|---|---|---|
| repo-skeleton_20260502 | Repo Skeleton + Sacred Interfaces + Core Primitives | 2026-05-02 | 90 |
| docker-sandbox_20260502 | Docker-backed SandboxProvider | 2026-05-02 | 11 |
| mcp-tool-provider_20260502 | MCP-backed ToolProvider | 2026-05-02 | 18 |
| temporal-worker_20260502 | Temporal-backed RunEngine | 2026-05-02 | 11 (+1 gated) |
| better-auth_20260502 | Better Auth-backed AuthProvider | 2026-05-02 | 19 (+ 4 api) |
| mission-lifecycle-smoke_20260502 | End-to-end mission lifecycle smoke test | 2026-05-02 | 14 (+1 gated) |

## Architecture Snapshot

| Provider | Status | Real impl |
|---|---|---|
| RunEngine | shipped | `TemporalRunEngine` in `apps/worker` |
| SandboxProvider | shipped | `DockerSandboxProvider` in `packages/adapters/docker` |
| AgentAdapter | not yet | `NoopAgentAdapter` placeholder |
| ToolProvider | shipped | `McpToolProvider` in `packages/adapters/mcp` |
| AuthProvider | shipped | `BetterAuthProvider` in `packages/auth` |
| BillingProvider | (cloud only) | `NoopBillingProvider` |
| StorageProvider | not yet | `MemoryStorageProvider` placeholder |
| TelemetryProvider | not yet | `StdoutTelemetryProvider` |

## End-to-End Smoke Test Status

`apps/worker/src/test/mission-lifecycle-e2e.test.ts` exercises the full integrated stack:

```
TestWorkflowEnvironment (Temporal local)
  → missionWorkflow
    → enforceBudget (NoopBillingProvider)
    → allocateSandbox (MemoryDockerSandboxProvider)
    → persistRunStatus(running) → real Postgres via withTenant
    → dispatchAgent (NoopAgentAdapter — real adapter is next wave)
    → recordCheckpoint
    → persistRunStatus(checkpointed)
    → wait for approval signal
    → produceReceipt
    → persistRunStatus(succeeded)
  → asserts started/checkpoint/completed events
  → asserts mission_runs row transitions
```

Plus: `McpToolProvider.list({orgId})` round-trips against an in-process MCP server; `BetterAuthProvider.resolveSession` rejects bogus tokens against the live Postgres + Better Auth schema.

Skipped via `ORCS_SKIP_E2E=1` for environments without Docker.

## Integration Receipt — Wave 1

- 5 parallel teams + 1 sequential coordinator (smoke test)
- ~31 minutes of parallel work; ~14 minutes of sequential merge + smoke
- Cold-cache `pnpm install && pnpm verify`: **34/34 tasks green**
- 163+ tests across the integrated tree
- All 5 sacred providers that v0 ships (RunEngine, SandboxProvider, ToolProvider, AuthProvider, plus the Storage/Telemetry no-ops) wired and self-verified via contract suites
- Single commit graph, no rebase or force-push needed
