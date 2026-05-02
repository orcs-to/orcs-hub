import {
  type Result,
  type RunEngine,
  type RunEngineCancelFailure,
  type RunEngineEvent,
  type RunEngineResumeFailure,
  type RunEngineStartFailure,
  err,
  ok,
} from "@orcs-to/core";
import type { Mission, MissionRunId, ReceiptId } from "@orcs-to/core";
import { checkpointId, missionRunId, receiptId } from "@orcs-to/core";
import type { Client, WorkflowHandle } from "@temporalio/client";
import { WorkflowNotFoundError } from "@temporalio/client";
import { temporal } from "@temporalio/proto";
import { type MissionWorkflowInput, type MissionWorkflowOutput, ORCS_TASK_QUEUE } from "./types.js";
import { approvalReceivedSignal, missionWorkflow } from "./workflows.js";

type WorkflowExecutionStatus = temporal.api.enums.v1.WorkflowExecutionStatus;

const STATUS = temporal.api.enums.v1.WorkflowExecutionStatus;

/**
 * Dependencies a `TemporalRunEngine` needs at construction. The Client
 * is injected (not built here) so tests can wire a `TestWorkflowEnvironment`
 * client and production can wire a real `Connection`-backed client.
 */
export type TemporalRunEngineDeps = {
  readonly client: Client;
  readonly taskQueue?: string;
  /** Polling cadence for `observe()`. Tests override to drain quickly. */
  readonly pollIntervalMs?: number;
};

/**
 * Translate `Mission` → `MissionWorkflowInput`. Workflow payloads are
 * deliberately a primitive subset of the full `Mission` aggregate so
 * Temporal's serializer is happy without custom payload converters.
 */
const toWorkflowInput = (
  mission: Mission,
  runId: MissionRunId,
  attempt: number,
): MissionWorkflowInput => ({
  missionRunId: runId,
  missionId: mission.id,
  orgId: mission.orgId,
  attempt,
  riskLevel: mission.riskLevel,
  approvalKind: mission.approvalPolicy.kind,
});

const newMissionRunId = (missionId: Mission["id"]): MissionRunId =>
  missionRunId(`run_${missionId}_${Date.now().toString(36)}`);

/**
 * Convert Temporal's workflow execution status into the engine's domain
 * event taxonomy. Only terminal statuses translate cleanly; intermediate
 * states (RUNNING) emit `started` once and then are observed via the
 * mission_runs row writes.
 */
const statusToEvent = (
  runId: MissionRunId,
  status: WorkflowExecutionStatus,
  failureMessage: string | null,
  resultReceiptId: ReceiptId | null,
): RunEngineEvent | null => {
  switch (status) {
    case STATUS.WORKFLOW_EXECUTION_STATUS_RUNNING:
      return { kind: "started", missionRunId: runId, at: new Date() };
    case STATUS.WORKFLOW_EXECUTION_STATUS_COMPLETED:
      return {
        kind: "completed",
        missionRunId: runId,
        receiptId: resultReceiptId ?? receiptId(`rct_${runId}`),
        at: new Date(),
      };
    case STATUS.WORKFLOW_EXECUTION_STATUS_FAILED:
      return {
        kind: "failed",
        missionRunId: runId,
        error: { code: "workflow-failed", message: failureMessage ?? "workflow failed" },
        at: new Date(),
      };
    case STATUS.WORKFLOW_EXECUTION_STATUS_CANCELED:
    case STATUS.WORKFLOW_EXECUTION_STATUS_TERMINATED:
      return {
        kind: "cancelled",
        missionRunId: runId,
        reason: failureMessage ?? "cancelled",
        at: new Date(),
      };
    case STATUS.WORKFLOW_EXECUTION_STATUS_TIMED_OUT:
      return {
        kind: "failed",
        missionRunId: runId,
        error: { code: "timed-out", message: "workflow timed out" },
        at: new Date(),
      };
    default:
      return null;
  }
};

/**
 * `RunEngine` backed by a Temporal workflow. The OSS deployment runs
 * `apps/worker` as a Temporal worker that registers `missionWorkflow`;
 * this class is the dispatch surface used by `apps/api`, the CLI, and
 * tests. Cloud reuses the same class with a Temporal Cloud-bound Client.
 */
export class TemporalRunEngine implements RunEngine {
  private readonly client: Client;
  private readonly taskQueue: string;
  private readonly pollIntervalMs: number;

  constructor(deps: TemporalRunEngineDeps) {
    this.client = deps.client;
    this.taskQueue = deps.taskQueue ?? ORCS_TASK_QUEUE;
    this.pollIntervalMs = deps.pollIntervalMs ?? 250;
  }

  async start(input: {
    readonly mission: Mission;
    readonly signal?: AbortSignal;
  }): Promise<Result<MissionRunId, RunEngineStartFailure>> {
    if (input.signal?.aborted) {
      return err({ kind: "engine-unavailable", reason: "aborted" });
    }
    if (input.mission.status !== "ready" && input.mission.status !== "draft") {
      return err({ kind: "policy-rejected", reason: `mission status is ${input.mission.status}` });
    }

    const runId = newMissionRunId(input.mission.id);
    const workflowInput = toWorkflowInput(input.mission, runId, 1);

    try {
      await this.client.workflow.start(missionWorkflow, {
        workflowId: runId,
        taskQueue: this.taskQueue,
        args: [workflowInput],
      });
      return ok(runId);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      return err({ kind: "engine-unavailable", reason: message });
    }
  }

  async cancel(input: {
    readonly missionRunId: MissionRunId;
    readonly reason: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineCancelFailure>> {
    if (input.signal?.aborted) return err("not-found");
    const handle = this.client.workflow.getHandle(input.missionRunId);
    try {
      const desc = await handle.describe();
      if (this.isTerminal(desc.status.code)) {
        return err("already-terminal");
      }
      await handle.cancel();
      return ok(undefined);
    } catch (cause) {
      if (cause instanceof WorkflowNotFoundError) return err("not-found");
      // For any other Temporal error, treat as terminal so callers can move on.
      return err("already-terminal");
    }
  }

  async resume(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, RunEngineResumeFailure>> {
    if (input.signal?.aborted) return err("not-found");
    const handle = this.client.workflow.getHandle(input.missionRunId);
    try {
      const desc = await handle.describe();
      if (this.isTerminal(desc.status.code)) {
        return err("not-paused");
      }
      await handle.signal(approvalReceivedSignal);
      return ok(undefined);
    } catch (cause) {
      if (cause instanceof WorkflowNotFoundError) return err("not-found");
      return err("not-paused");
    }
  }

  async *observe(input: {
    readonly missionRunId: MissionRunId;
    readonly signal?: AbortSignal;
  }): AsyncIterable<RunEngineEvent> {
    const runId = input.missionRunId;
    const handle = this.client.workflow.getHandle(runId);

    let lastEmittedKind: RunEngineEvent["kind"] | null = null;
    let emittedCheckpoint = false;

    while (!input.signal?.aborted) {
      let desc: Awaited<ReturnType<WorkflowHandle["describe"]>>;
      try {
        desc = await handle.describe();
      } catch {
        // Workflow not found yet (race with start) or already gc'd —
        // exit cleanly so callers can break out of the loop.
        return;
      }

      // Surface a synthetic `checkpoint` event the first time we see
      // the workflow has accepted a `recordCheckpoint` activity. We
      // detect it cheaply via history search; failure to detect just
      // means we never emit it, which is fine for the contract.
      if (!emittedCheckpoint) {
        const checkpoint = await this.tryEmitCheckpoint(runId, handle);
        if (checkpoint) {
          emittedCheckpoint = true;
          yield checkpoint;
          continue;
        }
      }

      const { failureMessage, resultReceiptId } = await this.tryFetchTerminalDetails(
        runId,
        handle,
        desc.status.code,
      );
      const event = statusToEvent(runId, desc.status.code, failureMessage, resultReceiptId);
      if (event && event.kind !== lastEmittedKind) {
        lastEmittedKind = event.kind;
        yield event;
        if (this.isTerminal(desc.status.code)) return;
      } else if (this.isTerminal(desc.status.code)) {
        return;
      }

      await this.delay(this.pollIntervalMs, input.signal);
    }
  }

  private isTerminal(status: WorkflowExecutionStatus): boolean {
    return (
      status === STATUS.WORKFLOW_EXECUTION_STATUS_COMPLETED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_FAILED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_CANCELED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_TERMINATED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_TIMED_OUT
    );
  }

  private async tryEmitCheckpoint(
    runId: MissionRunId,
    handle: WorkflowHandle,
  ): Promise<RunEngineEvent | null> {
    try {
      const history = await handle.fetchHistory();
      const events = history.events ?? [];
      for (const ev of events) {
        const completed = ev.activityTaskCompletedEventAttributes;
        const scheduled = completed
          ? events.find(
              (e) =>
                e.eventId?.toString() === completed.scheduledEventId?.toString() &&
                e.activityTaskScheduledEventAttributes,
            )
          : undefined;
        const activityType = scheduled?.activityTaskScheduledEventAttributes?.activityType?.name;
        if (activityType === "recordCheckpoint") {
          return {
            kind: "checkpoint",
            missionRunId: runId,
            checkpointId: checkpointId(`chk-${runId}`),
            at: new Date(),
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async tryFetchTerminalDetails(
    runId: MissionRunId,
    handle: WorkflowHandle,
    status: WorkflowExecutionStatus,
  ): Promise<{ failureMessage: string | null; resultReceiptId: ReceiptId | null }> {
    if (status === STATUS.WORKFLOW_EXECUTION_STATUS_COMPLETED) {
      try {
        const result = (await handle.result()) as MissionWorkflowOutput;
        return { failureMessage: null, resultReceiptId: result.receiptId };
      } catch {
        return { failureMessage: null, resultReceiptId: receiptId(`rct_${runId}`) };
      }
    }
    if (
      status === STATUS.WORKFLOW_EXECUTION_STATUS_FAILED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_CANCELED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_TERMINATED ||
      status === STATUS.WORKFLOW_EXECUTION_STATUS_TIMED_OUT
    ) {
      try {
        await handle.result();
        return { failureMessage: null, resultReceiptId: null };
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        return { failureMessage: message, resultReceiptId: null };
      }
    }
    return { failureMessage: null, resultReceiptId: null };
  }

  private async delay(ms: number, signal?: AbortSignal): Promise<void> {
    if (!ms) return;
    return new Promise<void>((resolve) => {
      const t = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(t);
        resolve();
      };
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
}
