import type { ErrorReport } from "../domain/mission-run.js";
import type { Mission } from "../domain/mission.js";
import type { CheckpointId, MissionId, MissionRunId, ReceiptId } from "../types/branded.js";
import type { Result } from "../types/result.js";

/**
 * Events emitted while observing a mission run. The OSS/in-process and
 * cloud/Temporal RunEngine implementations both produce this same shape.
 */
export type RunEngineEvent =
  | { readonly kind: "started"; readonly missionRunId: MissionRunId; readonly at: Date }
  | {
      readonly kind: "checkpoint";
      readonly missionRunId: MissionRunId;
      readonly checkpointId: CheckpointId;
      readonly at: Date;
    }
  | {
      readonly kind: "completed";
      readonly missionRunId: MissionRunId;
      readonly receiptId: ReceiptId;
      readonly at: Date;
    }
  | {
      readonly kind: "failed";
      readonly missionRunId: MissionRunId;
      readonly error: ErrorReport;
      readonly at: Date;
    }
  | {
      readonly kind: "cancelled";
      readonly missionRunId: MissionRunId;
      readonly reason: string;
      readonly at: Date;
    };

export type RunEngineStartFailure =
  | { readonly kind: "mission-not-found"; readonly missionId: MissionId }
  | { readonly kind: "policy-rejected"; readonly reason: string }
  | { readonly kind: "engine-unavailable"; readonly reason: string };

export type RunEngineCancelFailure = "not-found" | "already-terminal";
export type RunEngineResumeFailure = "not-found" | "not-paused";

/**
 * The execution plane. Wraps Temporal in cloud, an in-process scheduler
 * locally. Mission ownership: the engine creates a `MissionRun` row,
 * drives it through the lifecycle, and produces a Receipt at termination.
 *
 * Operations accept an optional `AbortSignal` to allow callers (HTTP
 * handlers, tests) to release client-side resources without changing the
 * underlying engine state — cancellation of the run itself is a separate
 * `cancel()` call.
 */
export interface RunEngine {
  /** Begin a new run for a ready mission. */
  start(input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<MissionRunId, RunEngineStartFailure>>;

  /** Stop a run (any non-terminal state). Idempotent in the sense that
   * a second cancel on a terminal run returns `already-terminal`. */
  cancel(input: {
    readonly missionRunId: MissionRunId;
    readonly reason: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineCancelFailure>>;

  /** Resume a checkpointed run after approval. */
  resume(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineResumeFailure>>;

  /** Stream lifecycle events. The iterator completes when the run reaches
   * a terminal state or `signal` is aborted. */
  observe(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): AsyncIterable<RunEngineEvent>;
}
