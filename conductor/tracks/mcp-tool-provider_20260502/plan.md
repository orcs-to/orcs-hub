# Implementation Plan: MCP-backed ToolProvider

**Track ID:** mcp-tool-provider_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [x] Complete

## Overview

Three phases. Phase 1 wires the package skeleton (deps, vitest, types). Phase 2 implements the adapter — config, client cache, list/describe/invoke, schema validation. Phase 3 ships the integration test against an in-process `McpServer`, the contract self-test, the changeset, and a workspace-wide `pnpm verify`.

TDD policy: per `workflow.md`, `packages/adapters/*` requires tests at the contract boundary. The contract test is added in Phase 2 alongside the implementation; Phase 3 layers the in-process integration on top.

---

## Phase 1: Package Wiring

### Tasks

- [x] Task 1.1: Add `@modelcontextprotocol/sdk`, `ajv`, `ajv-formats`, and `@orcs-to/db` deps to `packages/adapters/mcp/package.json`.
- [x] Task 1.2: Add `vitest.config.ts` for the package (matches `packages/db`).
- [x] Task 1.3: Run `pnpm install` and confirm the workspace resolves cleanly.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-mcp typecheck` is green (against the still-empty `src/`).

---

## Phase 2: Implementation

### Tasks

- [x] Task 2.1: `src/config.ts` — `McpServerConfig` discriminated union (stdio + in-memory) and `McpToolProviderDeps`.
- [x] Task 2.2: `src/schema-validator.ts` — Ajv-backed schema cache keyed by `toolId + updatedAt`.
- [x] Task 2.3: `src/client-registry.ts` — lazy connection cache. Opens an MCP `Client` per configured server, stores it, surfaces failures, and clears on transport error.
- [x] Task 2.4: `src/mcp-tool-provider.ts` — `McpToolProvider implements ToolProvider`. Implements `list/describe/invoke` per spec. Handles abort, validation, and tool-id namespace.
- [x] Task 2.5: `src/index.ts` — replace the no-op re-export with named exports for `McpToolProvider`, the config types, and re-export the upstream `ToolProvider` type for adapter consumers.
- [x] Task 2.6: `src/mcp-tool-provider.contract.test.ts` — runs `runToolProviderContract` against a provider configured with no servers and a stub DB (no live tools, contract still satisfied via the `tool-not-found` paths).
- [x] Task 2.7: `src/schema-validator.test.ts` — unit tests for the validator: valid input, missing required, type mismatch, format violation.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-mcp test` green.
- [x] Contract suite passes (4 contract tests + 4 schema-validator tests).

---

## Phase 3: Integration Test + Closure

### Tasks

- [x] Task 3.1: `src/test/in-process-server.ts` — boots a tiny `McpServer` exposing `echo`, returns a linked-pair transport for the client side.
- [x] Task 3.2: `src/mcp-tool-provider.integration.test.ts` — exercises list-merge, invoke-success, schema-violation, abort, and live-tool virtual id describe.
- [x] Task 3.3: Skip flag `ORCS_SKIP_MCP_INTEGRATION=1` honored via `describe.skipIf`.
- [x] Task 3.4: `.changeset/mcp-tool-provider.md` — minor bump for `@orcs-to/adapter-mcp`.
- [x] Task 3.5: Mark this plan complete and update `metadata.json`.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-mcp test` green (contract + integration).
- [x] `pnpm verify` green workspace-wide (typecheck + lint + test).
- [x] Lint clean (`pnpm exec biome check .`).

---

## Risks / Open Questions

- **MCP SDK churn.** SDK is on `1.x` and moves quickly. Pinning to a specific minor (`^1.20.0`) is the conservative choice; major bumps are an explicit upgrade.
- **Live tool schemas.** Some MCP servers omit `inputSchema.properties`. The validator gracefully accepts an empty object schema in that case.
- **DB-less testing.** The contract suite runs against an in-memory tools store that mimics the `withTenant`-fenced shape; the integration test uses real Drizzle queries against a testcontainers Postgres only when running the broader `@orcs-to/db` suite. For this adapter the DB is dependency-injected behind a small interface so unit tests stay self-contained.
