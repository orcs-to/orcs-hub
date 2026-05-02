---
"@orcs-to/adapter-claude-code": minor
---

Initial real implementation of the Claude-Agent-SDK-backed `AgentAdapter`.

- `ClaudeCodeAgentAdapter` implements the `AgentAdapter` sacred interface from `@orcs-to/core`. `capabilities()` advertises the `claude-agent-sdk` runtime with streaming, cancellation, and tool use; `supportedRiskLevels` covers `low | medium | high` (critical missions remain workflow-gated).
- `dispatch(input)` builds a structured Claude system prompt from `mission.objective`, `mission.context`, `mission.constraints`, and `mission.definitionOfDone`, forwards `orc.toolIds` as `allowedTools`, and translates the SDK's streamed `SDKMessage` flow into the orcs `AgentEvent` stream (`thought` / `tool-call` / `tool-result` / `completed` / `failed`).
- The SDK is injected via the constructor (`{ sdk: ClaudeAgentSdk }`) so unit tests substitute a fake without booting a real Claude process or holding an `ANTHROPIC_API_KEY`.
- `AbortSignal` is plumbed through an internal `AbortController` so workflow cancellation cleanly terminates the in-flight SDK call.
- Passes `runAgentAdapterContract` from `@orcs-to/core`.
- Live-API integration test gated by `ANTHROPIC_API_KEY` (skipped by default).
