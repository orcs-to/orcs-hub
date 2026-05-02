import type { AgentAdapter, AgentCapabilities, AgentEvent, DispatchInput } from "@orcs-to/core";
import type {
  ClaudeAgentSdkQueryOptions,
  ClaudeCodeAgentAdapterDeps,
  SdkMessage,
} from "./config.js";
import { mapSdkEventsToAgentEvents } from "./event-mapper.js";
import { buildSystemPrompt } from "./system-prompt.js";

/**
 * Real `AgentAdapter` backed by the `@anthropic-ai/claude-agent-sdk`
 * `query()` API. Builds a stable system prompt from the mission,
 * forwards the orc's allowed tool list, and translates the SDK's
 * streamed `SDKMessage` flow into the orcs `AgentEvent` stream consumed
 * by the Temporal workflow in `apps/worker`.
 *
 * The SDK is injected via `deps.sdk` so tests can substitute a fake
 * without booting a real Claude process or holding an
 * `ANTHROPIC_API_KEY`.
 */
export class ClaudeCodeAgentAdapter implements AgentAdapter {
  private readonly deps: ClaudeCodeAgentAdapterDeps;

  constructor(deps: ClaudeCodeAgentAdapterDeps) {
    this.deps = deps;
  }

  capabilities(): AgentCapabilities {
    return {
      runtime: "claude-agent-sdk",
      supportsStreaming: true,
      supportsCancellation: true,
      supportsToolUse: true,
      // `critical` is intentionally excluded — those missions require
      // the workflow's manual approval policy to gate every step
      // regardless of adapter capability.
      supportedRiskLevels: ["low", "medium", "high"],
    };
  }

  async *dispatch(input: DispatchInput): AsyncIterable<AgentEvent> {
    const { mission, orc, signal } = input;

    // Short-circuit if the caller already aborted before we started.
    if (signal?.aborted) {
      yield {
        kind: "failed",
        error: { code: "aborted", message: describeAbort(signal) },
        at: new Date(),
      };
      return;
    }

    const abortController = new AbortController();
    const onAbort = (): void => {
      // Forward the caller's abort to the SDK without leaking a custom
      // reason — the SDK handles its own cleanup on `controller.abort()`.
      abortController.abort();
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const systemPrompt = buildSystemPrompt(mission);
    const allowedTools = orc.toolIds.length > 0 ? [...orc.toolIds] : undefined;

    const queryOptions: ClaudeAgentSdkQueryOptions = {
      systemPrompt,
      abortController,
      ...(allowedTools ? { allowedTools } : {}),
      ...(this.deps.model ? { model: this.deps.model } : {}),
    };

    let stream: AsyncIterable<SdkMessage>;
    try {
      stream = this.deps.sdk.query({
        prompt: mission.objective,
        options: queryOptions,
      });
    } catch (error) {
      signal?.removeEventListener("abort", onAbort);
      yield {
        kind: "failed",
        error: toFailedError(error),
        at: new Date(),
      };
      return;
    }

    let terminalEmitted = false;
    try {
      for await (const event of mapSdkEventsToAgentEvents(stream)) {
        if (event.kind === "completed" || event.kind === "failed") {
          terminalEmitted = true;
        }
        yield event;
        if (terminalEmitted) return;
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
      // Belt-and-suspenders: if the consumer broke out of the loop early
      // we cancel the SDK so it stops doing work for events nobody will
      // observe.
      if (!abortController.signal.aborted) {
        abortController.abort();
      }
    }

    if (!terminalEmitted) {
      yield {
        kind: "failed",
        error: signal?.aborted
          ? { code: "aborted", message: describeAbort(signal) }
          : { code: "no-result", message: "SDK stream ended without a result message" },
        at: new Date(),
      };
    }
  }
}

const describeAbort = (signal: AbortSignal): string => {
  const reason = signal.reason;
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  return "dispatch aborted";
};

const toFailedError = (
  error: unknown,
): { readonly code: string; readonly message: string; readonly stack?: string } => {
  if (error instanceof Error) {
    return {
      code: error.name || "SdkError",
      message: error.message || "unknown SDK error",
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  if (typeof error === "string") {
    return { code: "SdkError", message: error };
  }
  try {
    return { code: "SdkError", message: JSON.stringify(error) };
  } catch {
    return { code: "SdkError", message: "non-serializable SDK error" };
  }
};
