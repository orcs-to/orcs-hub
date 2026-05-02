import type { Evidence } from "../domain/checkpoint.js";
import type { ErrorReport } from "../domain/mission-run.js";
import type { Mission, RiskLevel } from "../domain/mission.js";
import type { Orc, OrcRuntime } from "../domain/orc.js";
import type { ArtifactId, SandboxId, ToolId } from "../types/branded.js";

/**
 * Capability advertisement. A run engine queries `capabilities()` before
 * dispatching a mission so it can choose a compatible orc and reject
 * mismatched assignments early (e.g. critical-risk mission to an adapter
 * that does not support cancellation).
 */
export type AgentCapabilities = {
  readonly runtime: OrcRuntime;
  readonly supportsStreaming: boolean;
  readonly supportsCancellation: boolean;
  readonly supportsToolUse: boolean;
  readonly supportedRiskLevels: readonly RiskLevel[];
};

/**
 * Events streamed from a running agent. Mirrors the receipt action shape
 * but at execution time, before the receipt has been written. The run
 * engine consumes these events to drive checkpoints, record cost, and
 * accumulate the final receipt.
 */
export type AgentEvent =
  | { readonly kind: "thought"; readonly text: string; readonly at: Date }
  | {
      readonly kind: "tool-call";
      readonly toolId: ToolId;
      readonly input: unknown;
      readonly at: Date;
    }
  | {
      readonly kind: "tool-result";
      readonly toolId: ToolId;
      readonly output: unknown;
      readonly at: Date;
    }
  | { readonly kind: "artifact"; readonly artifactId: ArtifactId; readonly at: Date }
  | {
      readonly kind: "checkpoint-requested";
      readonly reason: string;
      readonly evidence: readonly Evidence[];
      readonly at: Date;
    }
  | { readonly kind: "completed"; readonly finalAnswer: string; readonly at: Date }
  | { readonly kind: "failed"; readonly error: ErrorReport; readonly at: Date };

export type DispatchInput = {
  readonly mission: Mission;
  readonly orc: Orc;
  readonly sandboxId: SandboxId | null;
  readonly signal?: AbortSignal;
};

/**
 * Wraps any agent runtime (Claude Code, Codex, OpenHands, LangGraph,
 * CrewAI, Mastra, MCP, ...). The adapter is stateless from the run
 * engine's perspective: the engine drives state, the adapter just emits.
 */
export interface AgentAdapter {
  capabilities(): AgentCapabilities;
  dispatch(input: DispatchInput): AsyncIterable<AgentEvent>;
}
