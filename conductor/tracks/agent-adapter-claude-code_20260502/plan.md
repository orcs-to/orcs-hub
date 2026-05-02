# Implementation Plan: Claude-Agent-SDK-backed AgentAdapter

**Track ID:** agent-adapter-claude-code_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [x] Complete

## Overview

Three phases. Phase 1 wires the package skeleton (deps, vitest, tsconfig).
Phase 2 implements the adapter — config types, system-prompt builder, the
event mapper, and the dispatch loop, plus the contract self-test against
a fake SDK. Phase 3 ships the integration test gated by
`ANTHROPIC_API_KEY`, the changeset, and a workspace-wide `pnpm verify` —
including a re-run of the wave-1 worker smoke test to confirm no
regression.

TDD policy: per `workflow.md`, `packages/adapters/*` requires tests at the
contract boundary. The contract test is added in Phase 2 alongside the
implementation; Phase 3 layers the live-API integration on top.

---

## Phase 1: Package Wiring

### Tasks

- [x] Task 1.1: Create `packages/adapters/claude-code/` with `package.json`
  (`@orcs-to/adapter-claude-code`), `tsconfig.json`, `tsconfig.build.json`,
  `vitest.config.ts`. Add `@anthropic-ai/claude-agent-sdk` and
  `@orcs-to/core` as deps.
- [x] Task 1.2: Run `pnpm install` and confirm the workspace resolves
  cleanly.
- [x] Task 1.3: `pnpm --filter @orcs-to/adapter-claude-code typecheck`
  green against an empty `src/`.

### Verification

- [x] `pnpm install` succeeds; new package surfaces in
  `pnpm -w list --depth -1`.

---

## Phase 2: Implementation + Contract Self-Test

### Tasks

- [x] Task 2.1: `src/config.ts` — `ClaudeCodeAgentAdapterDeps` and
  `ClaudeAgentSdk` minimal interface. The dep is the smallest slice of
  `@anthropic-ai/claude-agent-sdk` we actually call (`query()` signature)
  so tests can substitute a fake without re-implementing the whole SDK.
- [x] Task 2.2: `src/system-prompt.ts` — pure builder that turns a
  `Mission` into the headed system prompt string.
- [x] Task 2.3: `src/event-mapper.ts` — pure async generator that consumes
  the SDK's `AsyncIterable<SDKMessage>` and yields `AgentEvent`s. Handles
  `SDKAssistantMessage`, `SDKUserMessage` with `tool_use_result`, and
  `SDKResultMessage`. Thinking, redacted thinking, text, and tool_use
  blocks all map per the spec.
- [x] Task 2.4: `src/claude-code-agent-adapter.ts` —
  `ClaudeCodeAgentAdapter implements AgentAdapter`. `capabilities()` returns
  the runtime descriptor; `dispatch()` builds the system prompt, wires the
  abort controller, calls `sdk.query(...)`, and pipes the result through
  the event mapper. Catches thrown SDK errors and yields `failed`.
- [x] Task 2.5: `src/index.ts` — named exports for
  `ClaudeCodeAgentAdapter`, the config types, and a re-export of the
  upstream `AgentAdapter` interface for adapter consumers.
- [x] Task 2.6: `src/claude-code-agent-adapter.contract.test.ts` — runs
  `runAgentAdapterContract` against a fake SDK that yields a tiny
  text + result message stream.
- [x] Task 2.7: `src/event-mapper.test.ts` — unit tests for the mapper
  covering: text-only, thinking + text, single tool_use + tool_result,
  result-error, mid-stream throw, and abort-mid-stream.
- [x] Task 2.8: `src/system-prompt.test.ts` — unit tests for the
  builder: empty constraints, multiple DoD lines, no context.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-claude-code test` green.

---

## Phase 3: Integration Test + Closure

### Tasks

- [x] Task 3.1: `src/claude-code-agent-adapter.integration.test.ts` —
  gated by `ANTHROPIC_API_KEY`. Imports the *real* SDK, asks Claude to
  "say hello in one word", and asserts the stream terminates with a
  `completed` event whose `finalAnswer` is non-empty.
- [x] Task 3.2: `.changeset/agent-adapter-claude-code.md` — minor bump for
  `@orcs-to/adapter-claude-code`.
- [x] Task 3.3: Mark this plan complete and update `metadata.json`.
- [x] Task 3.4: Re-run `pnpm --filter @orcs-to/worker test` and confirm
  the wave-1 mission-lifecycle e2e smoke still passes unchanged.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-claude-code test` green.
- [x] `pnpm verify` green workspace-wide (typecheck + lint + test).
- [x] `pnpm --filter @orcs-to/worker test` green.
- [x] Lint clean (`pnpm exec biome check .`).

---

## Risks / Open Questions

- **SDK churn.** `@anthropic-ai/claude-agent-sdk` is on `0.2.x` and
  publishes a release roughly daily. The minimal injected `ClaudeAgentSdk`
  interface keeps the surface area small (one method, one return shape)
  so churn upstream rarely breaks the adapter. Pinning to `0.2.x` (caret)
  is the conservative choice; majors are an explicit upgrade.
- **`BetaMessage` content polymorphism.** The SDK ships ~15 content block
  kinds (text, thinking, tool_use, web_search results, code execution
  results, …). v0 explicitly handles `text`, `thinking`,
  `redacted_thinking`, and `tool_use`; everything else is logged as a
  `thought` with `[<block.type>]` placeholder content so traces don't
  silently lose information. Adding first-class mapping for the rest is
  a follow-up once the receipt schema decides how to render them.
- **Tool-result correlation.** The adapter reconstructs the `toolId` of a
  `tool_use_result` user message by looking back at the most recent
  `tool_use` block with the same `tool_use_id`. If the SDK ever inverts
  that ordering (results before uses) the mapping degrades to a
  best-effort `claude:unknown:<id>`; the test suite has a fixture for
  this case.
- **`ANTHROPIC_API_KEY` in CI.** The integration test is `skipIf(!key)`,
  so CI without the secret simply skips it. Operators wiring real cloud
  CI add the key to the test job.
