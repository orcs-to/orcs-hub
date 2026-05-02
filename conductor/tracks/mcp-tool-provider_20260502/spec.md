# Specification: MCP-backed ToolProvider

**Track ID:** mcp-tool-provider_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Replace the no-op re-export in `@orcs-to/adapter-mcp` with a real `McpToolProvider` that implements `ToolProvider` from `@orcs-to/core`. The provider connects to one or more MCP servers (each described by name + transport + endpoint), maintains live `Client` connections via `@modelcontextprotocol/sdk`, lists tools by merging `tools` rows from `@orcs-to/db` with the `tools/list` results of every connected server, and invokes tools after JSON-Schema-validating the input with `ajv`.

## Context

`tech-stack.md` names MCP the canonical tool/data access protocol on the Integration plane. The previous track (`repo-skeleton_20260502`) shipped the `ToolProvider` interface, the contract test suite, and the no-op `NoopToolProvider` plus the `tools` / `tool_credentials` Drizzle schemas. The MCP adapter package exists but only re-exports the no-op.

This track upgrades the adapter into the OSS default `ToolProvider`. Every later track that wants to invoke a tool from a mission run depends on this surface (worker, API tool-call routes, Claude Code adapter, tests). Building those callers without the real MCP plumbing forces them to mock more than the contract.

## User Story

- **As an orcs operator**, I configure orcs with one or more MCP servers and the tools they expose become invocable from missions, with input validation, tenancy enforcement, and cancellation respected.
- **As an orcs adapter author**, I import `McpToolProvider` from `@orcs-to/adapter-mcp`, give it a Drizzle client and an MCP server config, and pass `runToolProviderContract` against it without writing glue.

## Acceptance Criteria

- [ ] `McpToolProvider` class lives at `packages/adapters/mcp/src/mcp-tool-provider.ts`, implements `ToolProvider` from `@orcs-to/core`, and passes `runToolProviderContract(() => new McpToolProvider(deps))` against an empty config.
- [ ] Configured with one or more MCP server connections via a typed config (`name`, `transport: "stdio" | "in-memory"`, transport-specific fields). At least the `stdio` and `in-memory` transports are supported; HTTP/SSE is out of scope for v0 of the adapter.
- [ ] Maintains a connected MCP `Client` per server. On connection error, the provider records the failure and lazily reconnects on the next call. A persistent failure surfaces as `tool-error` from `invoke` and as a skipped server in `list`.
- [ ] `list({ orgId })` reads the org's `tools` rows from `@orcs-to/db` (filtered to `protocol = "mcp"`) inside `withTenant(db, orgId, ...)` AND merges in synthetic `Tool` descriptors built from the live `tools/list` responses of each connected MCP server. DB tools take precedence on id conflicts.
- [ ] `describe({ toolId, orgId })` looks up the tool in the DB inside `withTenant`. Returns `err("not-found")` if absent. Live MCP tools are addressable by their virtual id `mcp:<server-name>:<tool-name>`.
- [ ] `invoke({ toolId, orgId, missionRunId, input, signal })`:
  - Loads the tool inside `withTenant`. Returns `err({ kind: "tool-not-found" })` if absent.
  - Compiles + validates `input` against the tool's stored JSON Schema using `ajv` (with `ajv-formats`). On validation failure returns `err({ kind: "schema-violation", details })` with the human-readable error path.
  - Routes the call to the matching MCP `Client`. Returns `err({ kind: "tool-error", details })` on transport / protocol failure or `isError: true` results.
  - Returns the parsed `CallToolResult` (`content`, `structuredContent`) as `ok(...)`.
  - Honors the `AbortSignal` — aborting before/during the call cancels the in-flight request via the SDK's `RequestOptions.signal`.
- [ ] Integration test boots an in-process MCP `McpServer` exposing one `echo` tool, links it to the provider via `InMemoryTransport.createLinkedPair()`, and exercises `list`, `describe`, `invoke`, schema-violation, and abort.
- [ ] Skip flag `ORCS_SKIP_MCP_INTEGRATION=1` short-circuits the integration test (`describe.skipIf(...)`).
- [ ] `pnpm verify` green workspace-wide.
- [ ] `.changeset/mcp-tool-provider.md` minor entry for `@orcs-to/adapter-mcp`.

## Dependencies

- `@orcs-to/core` (provider interface, contract suite, branded IDs, Result)
- `@orcs-to/db` (tools schema, `withTenant`)
- `@modelcontextprotocol/sdk` (Client, McpServer, InMemoryTransport, StdioClientTransport, schemas)
- `ajv` + `ajv-formats` (JSON Schema validation)

## Out of Scope

- HTTP / SSE / streamable-http transports (will land alongside the API server when needed; stdio + in-memory cover OSS defaults and tests).
- Credential resolution against a secrets backend — the adapter accepts a `getCredential` hook but no real secret store integration ships in this track.
- Cross-server tool-name collisions beyond the `mcp:<server>:<name>` virtual id namespace.
- Live `notifications/tools/list_changed` push handling (we re-query on each `list` call instead).
- Synthesizing the merged tools back into the DB; merge happens in-memory at read time.

## Technical Notes

- **Virtual ids for live tools.** Tools discovered via `tools/list` are surfaced as `Tool` rows with id `mcp:<server-name>:<tool-name>`, `orgId` echoed from the caller, `protocol: "mcp"`, `endpoint: <server-name>`, `riskClass: "external"` (safe default — operator promotes to `safe` by inserting an explicit `tools` row), and a frozen `createdAt`/`updatedAt`.
- **Schema string.** The DB stores JSON Schema as a `string`. The adapter parses once, caches the compiled `ajv` validator on the tool id, and invalidates on schema change (detected via `updatedAt`).
- **Tenancy.** Every read of `tools` rows happens inside `withTenant(db, orgId, ...)`. Live MCP tools are not tenant-scoped at the protocol level, but the adapter only ever returns them under the requesting org's namespace; cross-org leakage is impossible because every `list/describe/invoke` accepts `orgId` and the live merge is performed per call.
- **Abort plumbing.** `client.callTool(params, schema, { signal })` propagates the `AbortSignal` to the SDK protocol layer. On abort the adapter returns `err({ kind: "tool-error", details: "aborted" })`.
- **Reconnect.** Connections are opened lazily on first use and cached. A failed call clears the cached client; the next call re-attempts a fresh connect. No infinite retry loop.
- **No default exports.** Named exports only. `.js` extensions on relative imports.
- **Vitest.** `vitest.config.ts` mirrors `packages/db`'s pattern (60s timeout for the integration test).

## Definition of Done

- `pnpm --filter @orcs-to/adapter-mcp test` green (contract + integration suites).
- `pnpm verify` green workspace-wide.
- `runToolProviderContract` self-test passes against `new McpToolProvider({ db: <test-db>, servers: [] })`.
- `packages/adapters/mcp/src/index.ts` exports `McpToolProvider` (and the supporting config types) by name; the no-op re-export is gone.
- A reviewer can wire the adapter into a worker or API route by writing only `new McpToolProvider({ db, servers: [...] })` and calling `provider.list/describe/invoke`.

---

_Generated by Conductor. Review and edit as needed._
