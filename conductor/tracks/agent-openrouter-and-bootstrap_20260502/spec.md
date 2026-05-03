# Specification: OpenRouter AgentAdapter + env-driven worker bootstrap

**Track ID:** agent-openrouter-and-bootstrap_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Two interlocking changes:

1. **New adapter — `@orcs-to/adapter-openrouter`.** A real `AgentAdapter`
   wrapping the official `openai` Node SDK pointed at OpenRouter's
   OpenAI-compatible `/api/v1` surface. Supports streaming, tool calls,
   AbortSignal cancellation, and OpenRouter-specific reasoning fields
   (`delta.reasoning` / `delta.reasoning_content`) emitted by reasoning
   models like `tencent/hy3-preview:free`, `deepseek-r1`, and
   `anthropic/claude-3.7-sonnet:thinking`.
2. **Env-driven `defaultProviders()` in `apps/worker`.** Wave 3 shipped
   seven sacred provider implementations but the worker still hardcodes
   `NoopAgentAdapter` + `NoopSandboxProvider` at boot. This track wires
   the existing real adapters (`ClaudeCodeAgentAdapter`,
   `MinioStorageProvider`, `OtelTelemetryProvider`) plus the new
   `OpenRouterAgentAdapter` behind environment-variable selectors so
   operators flip a flag to switch implementations — no code change, no
   restart-with-different-image.

The adapter implementation is the second concrete `AgentAdapter` (after
Claude Code) and validates the sacred interface against a non-Anthropic
runtime. The bootstrap rewrite is the smallest surface that converts
"shipped but unused" provider code into "actually running in
production."

## Context

`tech-stack.md` names the Integration plane as "any model behind an
OpenAI-compatible endpoint." OpenRouter is the canonical OSS-friendly
realization of that — one credential, every frontier model, plus the
`:free` reasoning models that make demos cheap. Adopting OpenRouter
also gives us a non-Anthropic adapter that exercises the
`AgentAdapter` contract from a different angle: streaming chat
completions instead of the SDK-driven `query()` flow, and
`tool_calls` instead of `tool_use` blocks.

OpenRouter's reasoning models emit chain-of-thought on a separate
streaming field. The OpenAI SDK's typing for chat completions does
not include it (it is OpenRouter-specific), so the adapter narrows
from `unknown` and emits the reasoning text as `thought` events, the
same shape Claude's `thinking` blocks produce. This lets the
downstream receipt + telemetry pipeline render OpenRouter reasoning
identically to Claude thinking with no special-cases.

`defaultProviders()` is the worker's wiring seam. Today it returns
`{ sandbox: NoopSandboxProvider, agent: NoopAgentAdapter }`. The
real Docker sandbox + storage + telemetry + auth + agent adapters
all exist but go unused unless a caller hand-wires them. The fix:
read `ORCS_AGENT_RUNTIME`, `ORCS_STORAGE`, `ORCS_TELEMETRY` from the
environment, lazy-import the matching adapter package, and construct
it with env-driven config. Adapters are kept as `optionalDependencies`
of the worker so installs that pin one runtime do not pull in every
SDK transitively.

## Goals

- `OpenRouterAgentAdapter` ships in a new package
  `packages/adapters/openrouter` (`@orcs-to/adapter-openrouter`).
- The adapter passes `runAgentAdapterContract` against a fake
  in-process `OpenAIClient`.
- `delta.reasoning` / `delta.reasoning_content` chunks emit
  `thought` events identical to Claude `thinking`.
- Tool calls round-trip end-to-end as `tool-call` events with
  `claude:`-style synthetic IDs (consistent with the Claude adapter so
  receipts render uniformly).
- A live-API integration test gated by `OPENROUTER_API_KEY` runs a
  tiny `tencent/hy3-preview:free` call and asserts a `completed` event.
- `defaultProviders()` is env-driven; defaults preserve the wave-1 noop
  behavior (no env vars → `NoopSandboxProvider` + `NoopAgentAdapter` +
  `StdoutTelemetryProvider`).
- Wave-1 e2e smoke test still passes unchanged.
- `pnpm verify` is workspace-green.

## Non-Goals

- Multi-turn tool-execution loop inside the adapter. v0 mirrors the
  Claude adapter: yield `tool-call`, expect external resolution from
  the run engine. A future track adds the in-adapter loop.
- Per-orc model overrides. The adapter takes a single `model` at
  construction time. A later track threads `orc.runtimeOptions.model`
  through.
- Auth / sandbox env wiring. Auth is constructed by `apps/api`, not
  the worker; sandbox env wiring is the docker-sandbox track.
- Real Docker sandbox swap. The wave-1 default stays
  `NoopSandboxProvider`; a follow-up track wires
  `DockerSandboxProvider` with its own env contract.

## Architecture

```
+--------------------------------------------------------------+
|                  apps/worker (boot)                          |
|                                                              |
|  defaultProviders()  ──────────────► providers-from-env.ts   |
|         │                                                    |
|         ▼                                                    |
|  ┌─────────────────────────────────────┐                     |
|  │ ORCS_AGENT_RUNTIME = openrouter     │                     |
|  │ ORCS_STORAGE       = minio          │                     |
|  │ ORCS_TELEMETRY     = otel           │                     |
|  └─────────────────────────────────────┘                     |
|         │                                                    |
|         ▼ (lazy dynamic import)                              |
|  @orcs-to/adapter-openrouter                                 |
|  @orcs-to/adapter-storage-minio                              |
|  @orcs-to/adapter-telemetry-otel                             |
+--------------------------------------------------------------+
```

```
+----------------------------------------+
|        OpenRouterAgentAdapter          |
+----------------------------------------+
| Mission ──► systemPrompt               |
| orc.toolIds ──► tools[]                |
| openai.chat.completions.create({       |
|   stream: true, model, ..., signal     |
| })                                     |
|                                        |
| stream chunks ───► AgentEvent          |
|   delta.reasoning      → thought       |
|   delta.content        → thought (acc) |
|   delta.tool_calls     → tool-call     |
|   finish_reason='stop' → completed     |
|   error/abort          → failed        |
+----------------------------------------+
```

## Env Vars Activate Which Providers

| Var | Values | Default | Selects |
|-----|--------|---------|---------|
| `ORCS_AGENT_RUNTIME` | `noop` \| `claude-code` \| `openrouter` | `noop` | `NoopAgentAdapter` / `ClaudeCodeAgentAdapter` / `OpenRouterAgentAdapter` |
| `ORCS_STORAGE` | `memory` \| `minio` | `memory` | (memory placeholder) / `MinioStorageProvider` |
| `ORCS_TELEMETRY` | `stdout` \| `otel` | `stdout` | `StdoutTelemetryProvider` / `OtelTelemetryProvider` |
| `OPENROUTER_API_KEY` | secret | — | required when `ORCS_AGENT_RUNTIME=openrouter` |
| `ORCS_OPENROUTER_MODEL` | string | `anthropic/claude-3.5-sonnet` | OpenRouter model slug |
| `ORCS_OPENROUTER_BASE_URL` | URL | `https://openrouter.ai/api/v1` | base URL override |
| `ORCS_OPENROUTER_HTTP_REFERER` | URL | — | OpenRouter `HTTP-Referer` header |
| `ORCS_OPENROUTER_APP_NAME` | string | — | OpenRouter `X-Title` header |
| `ANTHROPIC_API_KEY` | secret | — | required when `ORCS_AGENT_RUNTIME=claude-code` |
| `MINIO_ENDPOINT` | URL | `http://localhost:9000` | MinIO endpoint |
| `MINIO_ACCESS_KEY` | string | `minioadmin` | MinIO credential |
| `MINIO_SECRET_KEY` | secret | `minioadmin` | MinIO credential |
| `MINIO_BUCKET` | string | `orcs-artifacts` | bucket name |
| `MINIO_REGION` | string | `us-east-1` | AWS SDK region (MinIO ignores) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | URL | upstream default | OTel collector |

## Constraints

- `pnpm verify` must stay green workspace-wide with `ORCS_SKIP_E2E=1`.
- Wave-1 e2e smoke (`mission-lifecycle-e2e.test.ts`) does NOT call
  `defaultProviders()` — it constructs activities directly with
  `NoopAgentAdapter` — so the rewrite cannot regress it.
- Adapter packages are loaded via `await import(...)` so the worker
  starts even without the optional packages on disk; missing packages
  surface a clear "install `@orcs-to/adapter-X` to enable …" error
  only when the env points at them.
- No default exports anywhere (style guide).
- Branded IDs only (`toolId(...)`).
- `AbortSignal` plumbed through every async path.

## Risks

- **OpenRouter chunk shape drift.** OpenRouter mirrors OpenAI's chunk
  shape but adds reasoning fields. We narrow from `unknown` and treat
  unknown shapes as no-ops. Captured in mapper unit tests.
- **OpenAI SDK major bump.** The adapter pins `openai@^5` but accepts
  `openai@^4` at runtime via the minimal `OpenAIClient` interface. If
  the SDK reshapes streaming, only `openrouter-stream-mapper.ts`
  changes.
- **Dynamic-import error UX.** A typo in `ORCS_AGENT_RUNTIME` must
  produce an error pointing at the exact env var. Covered by
  `providers-from-env.test.ts`.
