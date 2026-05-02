import type {
  AgentAdapter,
  AgentCapabilities,
  AgentEvent,
  DispatchInput,
} from "../agent-adapter.js";

/**
 * No-op AgentAdapter that immediately emits a single `completed` event
 * with a canned final answer. Used for contract testing and as the
 * default fallback when no real adapter is wired.
 */
export class NoopAgentAdapter implements AgentAdapter {
  capabilities(): AgentCapabilities {
    return {
      runtime: "shell-script",
      supportsStreaming: true,
      supportsCancellation: true,
      supportsToolUse: false,
      supportedRiskLevels: ["low"],
    };
  }

  async *dispatch(_input: DispatchInput): AsyncIterable<AgentEvent> {
    yield {
      kind: "completed",
      finalAnswer: "noop adapter — no work performed",
      at: new Date(),
    };
  }
}
