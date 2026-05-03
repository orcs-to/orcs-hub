# Conductor — orcs

Navigation hub for project context.

## Quick Links

- [Product Definition](./product.md)
- [Product Guidelines](./product-guidelines.md)
- [Tech Stack](./tech-stack.md)
- [Workflow](./workflow.md)
- [Tracks](./tracks.md)
- [Code Style Guides](./code_styleguides/)

## Active Tracks

_(none active — 14 tracks closed across 3 waves; v0 surface architecturally complete)_

**Closed (Wave 1 — foundation + first 4 sacred providers + e2e smoke):**
- [repo-skeleton_20260502](./tracks/repo-skeleton_20260502/index.md) — Repo Skeleton + Sacred Interfaces + Core Primitives
- [docker-sandbox_20260502](./tracks/docker-sandbox_20260502/index.md) — Docker-backed SandboxProvider
- [mcp-tool-provider_20260502](./tracks/mcp-tool-provider_20260502/index.md) — MCP-backed ToolProvider
- [temporal-worker_20260502](./tracks/temporal-worker_20260502/index.md) — Temporal-backed RunEngine
- [better-auth_20260502](./tracks/better-auth_20260502/index.md) — Better Auth-backed AuthProvider
- [mission-lifecycle-smoke_20260502](./tracks/mission-lifecycle-smoke_20260502/index.md) — End-to-end mission lifecycle smoke test

**Closed (Wave 2 — AgentAdapter + GitHub + API surface + Web UI):**
- [agent-adapter-claude-code_20260502](./tracks/agent-adapter-claude-code_20260502/index.md) — Claude Agent SDK-backed AgentAdapter
- [github-adapter_20260502](./tracks/github-adapter_20260502/index.md) — GitHub adapter + webhook route
- [api-mission-routes_20260502](./tracks/api-mission-routes_20260502/index.md) — apps/api mission CRUD + checkpoint approval + OpenAPI/Scalar docs
- [web-control-plane_20260502](./tracks/web-control-plane_20260502/index.md) — apps/web mission/clans/receipts views

**Closed (Wave 3 — Storage + Telemetry + CLI quickstart + Web↔API wiring):**
- [storage-minio_20260502](./tracks/storage-minio_20260502/index.md) — MinIO/S3 StorageProvider
- [telemetry-otel_20260502](./tracks/telemetry-otel_20260502/index.md) — OpenTelemetry TelemetryProvider
- [cli-summon_20260502](./tracks/cli-summon_20260502/index.md) — `npx @orcs-to/orcs summon` brings up full local stack
- [api-real-fetch-client_20260502](./tracks/api-real-fetch-client_20260502/index.md) — Web→API FetchApiClient + CORS + msw tests

**Closed (Wave 4 — OpenRouter + bootstrap + listings + GitHub loop closer):**
- [agent-openrouter-and-bootstrap_20260502](./tracks/agent-openrouter-and-bootstrap_20260502/index.md) — `OpenRouterAgentAdapter` (live-tested against `tencent/hy3-preview:free`) + env-driven `defaultProviders()`
- [listing-routes_20260502](./tracks/listing-routes_20260502/index.md) — API GETs for clans/orcs/receipts/approvals/run-events; web no longer falls back to fixtures
- [github-pr-from-receipt_20260502](./tracks/github-pr-from-receipt_20260502/index.md) — `closeGithubLoop` activity opens PR + comments back at receipt time

<!-- Auto-populated by /conductor:new-track -->

## Getting Started

Run `/conductor:new-track` to create your first feature track.

## One-line Pitch

orcs — missions in, receipts out. Open-source orchestration system for delegating, supervising, and auditing AI agent work.
