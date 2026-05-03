# Implementation Plan: OpenRouter AgentAdapter + env-driven bootstrap

**Track ID:** agent-openrouter-and-bootstrap_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [ ] In Progress

## Overview

Three phases. Phase 1 wires the new `@orcs-to/adapter-openrouter`
package skeleton + the OpenAI SDK dep. Phase 2 implements the
adapter (system prompt builder reused from the Claude adapter shape,
stream mapper, dispatch loop, contract self-test). Phase 3 ships the
env-driven `defaultProviders()` rewrite — extracted to
`apps/worker/src/providers-from-env.ts` for testability — together
with the live-API integration test, the changeset, and a
workspace-wide `pnpm verify` confirming the wave-1 e2e smoke still
passes.

TDD: contract test in Phase 2 alongside the adapter; env-resolution
unit tests in Phase 3 alongside `providers-from-env.ts`. Live
integration is gated by `OPENROUTER_API_KEY` and skipped by default.

---

## Phase 1: Package Wiring

### Tasks

- [x] Task 1.1: Create `packages/adapters/openrouter/` with
  `package.json`, `tsconfig.json`, `tsconfig.build.json`,
  `vitest.config.ts`. Add `openai` ^5 and `@orcs-to/core` as deps.
- [x] Task 1.2: `pnpm install`; confirm workspace resolves cleanly.
- [x] Task 1.3: `pnpm --filter @orcs-to/adapter-openrouter typecheck`
  passes against an empty `src/`.

### Verification

- [x] `@orcs-to/adapter-openrouter` shows up in `pnpm -w list --depth -1`.

---

## Phase 2: Adapter Implementation + Contract Self-Test

### Tasks

- [x] Task 2.1: `src/config.ts` — `OpenRouterAgentAdapterDeps` and
  the minimal `OpenAIClient` interface (just the slice of
  `chat.completions.create()` we call). Constructor takes
  `{ apiKey, model, baseURL?, httpReferer?, appName? }` plus optional
  `openai: OpenAIClient` for test injection.
- [x] Task 2.2: `src/system-prompt.ts` — same builder shape as
  `@orcs-to/adapter-claude-code`'s, kept local so the adapters do
  not couple to each other.
- [x] Task 2.3: `src/openrouter-stream-mapper.ts` — pure async
  generator translating OpenAI/OpenRouter streaming chunks
  (`delta.reasoning`, `delta.reasoning_content`, `delta.content`,
  `delta.tool_calls`, `finish_reason`) into orcs `AgentEvent`s.
- [x] Task 2.4: `src/openrouter-agent-adapter.ts` — `AgentAdapter`
  implementation. `capabilities()` advertises
  `runtime: "openai-agents-sdk"`, streaming + cancellation + tool use,
  `["low","medium","high"]` risk levels. `dispatch()` builds the
  system prompt, maps `orc.toolIds` to OpenAI `tools[]`, calls
  `client.chat.completions.create({ stream: true, signal, ... })`,
  and pipes through the mapper. Honors caller `AbortSignal`.
- [x] Task 2.5: `src/index.ts` — public exports.
- [x] Task 2.6: `src/openrouter-stream-mapper.test.ts` — table-driven
  tests covering text-only chunks, reasoning chunks, tool-call
  chunks, abort, and the `finish_reason` terminal.
- [x] Task 2.7: `src/openrouter-agent-adapter.test.ts` — unit tests
  with an injected fake `OpenAIClient` covering the same cases as the
  Claude adapter (capabilities, prompt forwarding, tool ID forwarding,
  completed/failed, abort).
- [x] Task 2.8: `src/openrouter-agent-adapter.contract.test.ts` —
  `runAgentAdapterContract(() => new OpenRouterAgentAdapter({ openai: fake, apiKey: "x", model: "x" }))`.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-openrouter test` green.
- [x] `pnpm --filter @orcs-to/adapter-openrouter typecheck` green.

---

## Phase 3: Worker Bootstrap + Integration + Release

### Tasks

- [x] Task 3.1: `apps/worker/src/providers-from-env.ts` — extract the
  env-resolution into a single async function
  `resolveProvidersFromEnv(env: ReadonlyRecord<string,string|undefined>): Promise<{ sandbox, agent, telemetry }>`.
  Returns the noop providers when env keys are unset; lazy-imports
  the matching adapter package otherwise. Throws a clear error
  ("install `@orcs-to/adapter-openrouter` to enable
  `ORCS_AGENT_RUNTIME=openrouter`") when the dynamic import fails.
- [x] Task 3.2: `apps/worker/src/providers-from-env.test.ts` —
  unit-tests every env permutation (defaults, openrouter, claude-code,
  minio, otel) using stubs for the dynamic imports. Tests inject the
  `importer` so we do not need the adapter packages on disk inside
  the test process.
- [x] Task 3.3: Update `apps/worker/src/activities.ts` —
  `defaultProviders()` becomes async, delegates to
  `resolveProvidersFromEnv(process.env)`. Returned shape grows to
  include `telemetry` so the bootstrap can construct the worker's
  telemetry from env.
- [x] Task 3.4: Update `apps/worker/src/index.ts` to await the new
  async `defaultProviders()` and use the env-resolved telemetry
  provider.
- [x] Task 3.5: Add adapter packages as deps in
  `apps/worker/package.json`. They are listed as **regular**
  `dependencies` — pnpm workspaces resolve via `workspace:*`
  symlinks at zero cost, and the lazy `await import()` keeps the
  runtime cost zero when the env points at `noop` defaults. No
  `optionalDependencies` ceremony required.
- [x] Task 3.6: `src/openrouter-agent-adapter.integration.test.ts` —
  live-API smoke: skipped unless `OPENROUTER_API_KEY` is set; calls
  `tencent/hy3-preview:free` with a one-word prompt and asserts the
  stream terminates with a `completed` event.
- [x] Task 3.7: `.changeset/agent-openrouter-and-bootstrap.md` —
  minor for `@orcs-to/adapter-openrouter`, patch for
  `@orcs-to/worker`.
- [x] Task 3.8: `pnpm verify` workspace-wide with
  `ORCS_SKIP_E2E=1 ORCS_SKIP_DOCKER_INTEGRATION=1 ORCS_SKIP_TEMPORAL_INTEGRATION=1`
  green.
- [x] Task 3.9: Re-run `apps/worker` mission-lifecycle e2e smoke
  (manually if Docker is up) to confirm no regression. Confirm by
  inspection: smoke test does not call `defaultProviders()`.

### Verification

- [x] `pnpm verify` green workspace-wide (with skip flags).
- [x] No env vars set → worker boots with all noops + stdout
  telemetry, identical to wave-1 behavior.
- [x] `ORCS_AGENT_RUNTIME=openrouter` + `OPENROUTER_API_KEY=…` →
  worker boots with `OpenRouterAgentAdapter`.
- [x] Track `metadata.json` records all commits.
