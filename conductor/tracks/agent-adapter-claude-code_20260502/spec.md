# Specification: Claude-Agent-SDK-backed AgentAdapter

**Track ID:** agent-adapter-claude-code_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Replace the `NoopAgentAdapter` default with a real `ClaudeCodeAgentAdapter` that
satisfies the `AgentAdapter` sacred interface from `@orcs-to/core`. The adapter
wraps the official `@anthropic-ai/claude-agent-sdk` `query()` API: it builds a
Claude system prompt from the mission's objective/context/constraints/DoD,
invokes the SDK with the orc's allowed tool list, and translates the SDK's
streamed `SDKMessage` flow (assistant text, thinking, tool_use, user tool
results, final result) into the orcs `AgentEvent` stream
(`thought` / `tool-call` / `tool-result` / `completed` / `failed`).

The implementation lands in a new package `packages/adapters/claude-code`
published as `@orcs-to/adapter-claude-code`. It is the first concrete
`AgentAdapter` and unblocks every later track that needs to dispatch a real
agent (`apps/worker` activities, the upcoming receipt-generation track,
end-to-end tool-call traces).

## Context

`tech-stack.md` names "Claude Code / Claude Agent SDK" as the OSS-default agent
runtime on the Integration plane. The previous wave-1 tracks shipped the
`AgentAdapter` interface (`packages/core/src/providers/agent-adapter.ts`), the
contract suite (`runAgentAdapterContract`), and a `NoopAgentAdapter` that
emits a single canned `completed` event so the Temporal workflow can
round-trip end-to-end without a live LLM call.

This track upgrades the OSS default: orcs operators with an
`ANTHROPIC_API_KEY` (or any Claude Code OAuth identity) get real agent
execution by wiring `new ClaudeCodeAgentAdapter({ sdk })` into the worker's
`createActivities` `agent:` slot. The Temporal workflow does not change; the
activity contract does not change; only the adapter implementation changes.

The Claude Agent SDK exposes `query()` returning an `AsyncGenerator<SDKMessage>`.
Each `SDKAssistantMessage` carries a `BetaMessage` whose `content` array is a
sequence of `text`, `thinking`, and `tool_use` blocks. Tool results arrive as
`SDKUserMessage` records with `tool_use_result` set. The final step is a
`SDKResultMessage` (`success` or `error`). Cancellation is plumbed via an
`AbortController` passed to `query()`.

This adapter is **not** a wrapper around the locally-installed Claude Code
binary — that path is the SDK's `executable` option and is left to operator
config. The sacred contract is the `AgentAdapter` interface; the SDK is an
injected dependency so tests can substitute a fake without booting a Claude
process.

## User Story

- **As an orcs operator**, I configure orcs with an `ANTHROPIC_API_KEY` and
  every mission assigned to a Claude orc runs against the real Claude Agent
  SDK, with thoughts, tool calls, and the final answer surfaced through the
  same `AgentEvent` stream the workflow already consumes from the no-op.
- **As an orcs adapter author**, I import `ClaudeCodeAgentAdapter` from
  `@orcs-to/adapter-claude-code`, hand it the SDK module (or a fake), and
  pass `runAgentAdapterContract` against it without writing glue.
- **As an orcs developer**, I get a stable mapping between Claude SDK message
  kinds and orcs `AgentEvent` kinds, so receipts and traces match the
  vocabulary the rest of the system speaks.

## Acceptance Criteria

- [ ] `ClaudeCodeAgentAdapter` class lives at
  `packages/adapters/claude-code/src/claude-code-agent-adapter.ts`,
  implements `AgentAdapter` from `@orcs-to/core`, and passes
  `runAgentAdapterContract(() => new ClaudeCodeAgentAdapter(deps))` against
  a fake SDK injected at construction time.
- [ ] `capabilities()` returns `{ runtime: "claude-agent-sdk",
  supportsStreaming: true, supportsCancellation: true, supportsToolUse: true,
  supportedRiskLevels: ["low", "medium", "high"] }`. (`critical` excluded
  because critical missions require a manual approval policy regardless.)
- [ ] `dispatch(input)` is an `AsyncIterable<AgentEvent>`:
  - Builds a structured system prompt string composed of `mission.objective`,
    `mission.context`, `mission.constraints`, and `mission.definitionOfDone`.
  - Calls the injected SDK's `query({ prompt, options })` with the orc's
    `toolIds` mapped to allowed tool names and an `AbortController` linked
    to the caller's `AbortSignal`.
  - Maps SDK messages: assistant `thinking` block → `thought`; assistant
    `text` block → `thought` (intermediate) or `completed` (final, when the
    `SDKResultSuccess` follows); assistant `tool_use` block → `tool-call`;
    user `tool_use_result` → `tool-result`; `SDKResultSuccess` → `completed`
    (final answer = `result` field); `SDKResultError` or thrown SDK error →
    `failed` with a structured `ErrorReport`.
  - Honors `signal` — aborting before or during iteration ends the SDK call
    cleanly and yields a `failed` event with `code: "aborted"` (unless the
    signal fired after a terminal event was already yielded).
- [ ] Branded `ToolId`s on `tool-call` / `tool-result` events use a stable
  `claude:<toolName>:<sdkToolUseId>` synthetic id that round-trips between
  call and result. (The orc's `toolIds` are the *allowed* set; the events
  carry the *actual* SDK tool-use id so reviewers can correlate them.)
- [ ] Contract self-test passes via `runAgentAdapterContract` with a fake
  SDK that yields a single text + result message — no `ANTHROPIC_API_KEY`
  needed.
- [ ] Integration test gated by `ANTHROPIC_API_KEY` (skipped by default when
  the key is absent) runs a tiny real query against the SDK and asserts the
  stream terminates with a `completed` event whose `finalAnswer` is
  non-empty.
- [ ] `pnpm --filter @orcs-to/adapter-claude-code test` green.
- [ ] `pnpm verify` green workspace-wide.
- [ ] `pnpm --filter @orcs-to/worker test` still green — the existing
  wave-1 mission-lifecycle smoke test must keep passing unchanged.
- [ ] `.changeset/agent-adapter-claude-code.md` minor entry for
  `@orcs-to/adapter-claude-code`.

## Dependencies

- `@orcs-to/core` (provider interface, contract suite, branded IDs, domain
  types — `Mission`, `Orc`, `AgentEvent`, `ErrorReport`)
- `@anthropic-ai/claude-agent-sdk` (latest minor — `0.2.x` at the time of
  writing) — injected via constructor so tests can substitute a fake.

This track does **not** depend on the parallel `mcp-tool-provider` or
`docker-sandbox` tracks; the adapter only consumes the orc's `toolIds` and
forwards them to the SDK as allowed tool names. Tool execution is the SDK's
concern (it routes through whatever MCP client the operator configured at
the SDK level); orcs only observes the events.

## Out of Scope

- **Custom tool registration through orcs's `ToolProvider`.** v0 forwards
  `orc.toolIds` to the SDK as the `allowedTools` allowlist. Wiring orcs's
  `McpToolProvider` into the SDK's MCP server registry is a follow-up
  track (the SDK already accepts `mcpServers: Record<string, McpServerConfig>`
  but the mapping deserves its own design).
- **Multi-turn streaming input.** v0 sends `mission.objective` as a single
  string prompt; full streaming-input mode (with `setPermissionMode`,
  `setModel`, `interrupt` from inside the workflow) lands when the worker
  needs interactive checkpoints.
- **Permission callbacks (`canUseTool`).** v0 trusts the SDK's default
  permission flow; orcs's risk-based checkpoints land at the workflow
  level, not the adapter level.
- **Model selection per mission.** v0 leaves model choice to the SDK
  default (env / settings driven). Per-orc model overrides are a follow-up.
- **Receipt persistence.** The adapter only emits events; the
  receipt-generation track is what writes them to Postgres.
- **Cost / token accounting plumbed into `AgentEvent`.** The current event
  shape has no cost field; the SDK emits `total_cost_usd` and per-model
  usage on `SDKResultMessage`. Threading that through requires a core
  change and is deferred to the receipt-generation track.

## Technical Notes

- **System prompt assembly.** Concatenate the mission fields with stable
  headings so receipts and prompt-cache prefixes are reproducible:
  ```
  # Objective
  <mission.objective>

  # Context
  <mission.context>

  # Constraints
  - <constraint 1>
  - <constraint 2>

  # Definition of Done
  - <dod 1>
  ```
  Pass via `options.systemPrompt: <string>`. (The SDK accepts a plain
  string for a custom system prompt; the `claude_code` preset is *not*
  used here because we want orcs to own the steering.)
- **Tool allowlist.** Map `orc.toolIds` to the strings the SDK expects via
  `options.allowedTools`. Tool ids that follow the
  `mcp:<server>:<tool>` virtual-id convention from the MCP track are
  passed through unchanged (the SDK accepts `mcp__<server>__<tool>`-style
  names; v0 relays the orc's id verbatim and the operator is responsible
  for matching MCP server config in the SDK).
- **Event mapping.**
  - `SDKSystemMessage` (`subtype: 'init'`, `compact_boundary`, etc.):
    swallowed. They carry session metadata, not work product.
  - `SDKAssistantMessage`: iterate `message.content` blocks in order:
    - `text` → emit `thought` (intermediate) — the *final* assistant text
      is captured by the trailing `SDKResultSuccess.result` and surfaces as
      `completed.finalAnswer`. We avoid duplicating the final text as a
      thought.
    - `thinking` / `redacted_thinking` → emit `thought`. (Redacted thinking
      becomes a single `[redacted thinking]` placeholder so reviewers know
      *something* was redacted.)
    - `tool_use` → emit `tool-call` with synthetic `ToolId =
      claude:<name>:<sdkToolUseId>` and `input = block.input`.
    - All other server-tool blocks (web_search, code_execution, etc.):
      treat as `tool-call` + `tool-result` based on whether the block is a
      use or a result; for v0 we emit them as `tool-call` only and rely on
      the next user message to carry results.
  - `SDKUserMessage` with `tool_use_result` set: emit `tool-result`. The
    `toolId` is reconstructed by looking up the `tool_use_id` in the
    `MessageParam`'s content blocks; if not findable, drop the event (it
    was a synthetic user message, not a result).
  - `SDKResultSuccess`: emit `completed` with `finalAnswer = result`.
  - `SDKResultError`: emit `failed` with code = subtype, message = first
    `errors[0]` (or `subtype`).
  - Thrown SDK error / unhandled rejection: emit `failed` with code from
    `error.name`, message from `error.message`.
- **Cancellation.** Construct an internal `AbortController` whose
  `abort()` is called on `signal.aborted` *and* on premature
  `breakIterator`. Pass it as `options.abortController` so the SDK
  cancels in-flight HTTP work. After abort, yield a single `failed`
  event with `code: "aborted"` unless a terminal event was already
  emitted.
- **No default exports.** Named exports only. `.js` extensions on
  relative imports.
- **Vitest.** `vitest.config.ts` mirrors the MCP adapter's pattern.

## Definition of Done

- `pnpm --filter @orcs-to/adapter-claude-code test` green (contract +
  integration suites).
- `pnpm verify` green workspace-wide.
- `pnpm --filter @orcs-to/worker test` green (wave-1 e2e smoke unaffected).
- `runAgentAdapterContract` self-test passes against
  `new ClaudeCodeAgentAdapter({ sdk: fakeSdk })`.
- `packages/adapters/claude-code/src/index.ts` exports
  `ClaudeCodeAgentAdapter` and the supporting types by name.
- A reviewer can wire the adapter into the worker by writing only
  `new ClaudeCodeAgentAdapter({ sdk: claudeAgentSdk })` in
  `defaultProviders()` and watching real Claude SDK events flow through
  the existing Temporal workflow.

---

_Generated by Conductor. Review and edit as needed._
