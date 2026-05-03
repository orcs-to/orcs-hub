---
"@orcs-to/adapter-openrouter": minor
"@orcs-to/worker": patch
---

Ship `@orcs-to/adapter-openrouter` and rewire `apps/worker`'s `defaultProviders()` to be env-driven.

- New `OpenRouterAgentAdapter` implements the `AgentAdapter` sacred interface from `@orcs-to/core`. `capabilities()` advertises the `openai-agents-sdk` runtime with streaming, cancellation, and tool use; `supportedRiskLevels` covers `low | medium | high` (critical missions remain workflow-gated).
- `dispatch()` builds a Claude-shape system prompt from `mission.objective`, `mission.context`, `mission.constraints`, and `mission.definitionOfDone`, forwards `orc.toolIds` as OpenAI `tools[]`, and translates the OpenRouter streaming `chat.completions.create({ stream: true })` flow into the orcs `AgentEvent` stream. OpenRouter-specific `delta.reasoning` / `delta.reasoning_content` chunks emit `thought` events identical to Claude `thinking` so receipts render reasoning uniformly across runtimes.
- The OpenAI client is injected via the constructor (`{ apiKey, model, baseURL?, httpReferer?, appName?, openai? }`) so unit tests substitute a fake without holding an `OPENROUTER_API_KEY` or hitting the network.
- `AbortSignal` is plumbed through the SDK's `RequestOptions.signal` so workflow cancellation cleanly terminates the in-flight call.
- Passes `runAgentAdapterContract` from `@orcs-to/core`. Live-API integration test gated by `OPENROUTER_API_KEY` (skipped by default; defaults to the free `tencent/hy3-preview:free` reasoning model).
- `apps/worker`'s `defaultProviders()` is now async and resolves the agent / storage / telemetry providers from env vars:
  - `ORCS_AGENT_RUNTIME` = `noop` | `claude-code` | `openrouter` (default `noop`)
  - `ORCS_STORAGE` = `memory` | `minio` (default `memory`)
  - `ORCS_TELEMETRY` = `stdout` | `otel` (default `stdout`)
  - When the selector points at a real adapter, the matching package is loaded via dynamic `import()` so the worker boots even when optional adapter packages are absent. Missing API keys or missing packages surface clear, env-var-pointing errors at boot.
  - Defaults preserve the wave-1 noop behavior; the mission-lifecycle e2e smoke test continues to pass unchanged because it constructs its activities directly with `NoopAgentAdapter` rather than going through `defaultProviders()`.
- `apps/worker/package.json` adds `@orcs-to/adapter-openrouter`, `@orcs-to/adapter-claude-code`, `@orcs-to/adapter-storage-minio`, and `@orcs-to/adapter-telemetry-otel` as workspace dependencies. Workspace symlinks have zero install cost and lazy `await import()` keeps runtime cost zero when the env points at noop defaults.
