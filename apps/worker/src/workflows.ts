import {
  CancelledFailure,
  condition,
  defineSignal,
  proxyActivities,
  setHandler,
} from "@temporalio/workflow";
import type { Activities } from "./activities.js";
import {
  APPROVAL_RECEIVED_SIGNAL,
  type MissionWorkflowInput,
  type MissionWorkflowOutput,
} from "./types.js";

/**
 * Activities are imported via `proxyActivities` so the workflow code
 * never reaches into Node-only modules. Timeouts are conservative for
 * v0; later tracks tune per-activity once real implementations land.
 */
const {
  allocateSandbox,
  dispatchAgent,
  enforceBudget,
  recordCheckpoint,
  produceReceipt,
  persistRunStatus,
} = proxyActivities<Activities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 1 },
});

/**
 * `closeGithubLoop` runs in its own proxy block so the GitHub-side
 * timeout is independent of the core lifecycle activities. The 30s
 * budget is generous for three Octokit calls; failure does not retry
 * because the activity itself is best-effort and swallows errors.
 */
const { closeGithubLoop } = proxyActivities<Activities>({
  startToCloseTimeout: "30 seconds",
  retry: { maximumAttempts: 1 },
});

/** Signal definition shared between workflow + client. */
export const approvalReceivedSignal = defineSignal(APPROVAL_RECEIVED_SIGNAL);

/**
 * Mission lifecycle as a Temporal workflow.
 *
 *   queued → running → (checkpointed → wait for approval →) succeeded
 *
 * Cancellation surfaces as `CancelledFailure` and is translated into a
 * `cancelled` `mission_runs` row before re-throwing — Temporal needs
 * the failure to propagate so the workflow execution itself reaches
 * the `Cancelled` terminal state.
 */
export const missionWorkflow = async (
  input: MissionWorkflowInput,
): Promise<MissionWorkflowOutput> => {
  let approved = input.approvalKind === "auto";

  setHandler(approvalReceivedSignal, () => {
    approved = true;
  });

  await persistRunStatus({
    status: "queued",
    missionRunId: input.missionRunId,
    orgId: input.orgId,
    missionId: input.missionId,
    attempt: input.attempt,
    startedAt: new Date().toISOString(),
  });

  try {
    await enforceBudget({ missionRunId: input.missionRunId, orgId: input.orgId });

    const { sandboxId } = await allocateSandbox({
      missionRunId: input.missionRunId,
      orgId: input.orgId,
    });

    await persistRunStatus({
      status: "running",
      missionRunId: input.missionRunId,
      orgId: input.orgId,
      sandboxId,
    });

    const { plan, summary } = await dispatchAgent({
      missionRunId: input.missionRunId,
      sandboxId,
      missionId: input.missionId,
    });

    if (!approved) {
      const { checkpointId } = await recordCheckpoint({
        missionRunId: input.missionRunId,
        orgId: input.orgId,
        sandboxId,
        reason: `approval-required:${input.approvalKind}`,
      });

      await persistRunStatus({
        status: "checkpointed",
        missionRunId: input.missionRunId,
        orgId: input.orgId,
        sandboxId,
        checkpointId,
      });

      // Suspend until either a signal arrives or the workflow is cancelled.
      await condition(() => approved);
    }

    const { receiptId } = await produceReceipt({
      missionRunId: input.missionRunId,
      orgId: input.orgId,
      missionId: input.missionId,
      plan,
      summary,
    });

    // Best-effort close of the GitHub loop. Failures here MUST NOT fail
    // the mission — the receipt is the durable artifact, the GitHub PR
    // is convenience surface. A swallowed exception is recorded via
    // workflow logger so it surfaces in operator triage.
    try {
      await closeGithubLoop({
        missionRunId: input.missionRunId,
        missionId: input.missionId,
        orgId: input.orgId,
        receiptId,
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      console.warn(`[workflow] closeGithubLoop failed (non-fatal): ${message}`);
    }

    await persistRunStatus({
      status: "succeeded",
      missionRunId: input.missionRunId,
      orgId: input.orgId,
      receiptId,
      endedAt: new Date().toISOString(),
    });

    return {
      missionRunId: input.missionRunId,
      receiptId,
      status: "succeeded",
    };
  } catch (cause) {
    if (cause instanceof CancelledFailure) {
      await persistRunStatus({
        status: "cancelled",
        missionRunId: input.missionRunId,
        orgId: input.orgId,
        reason: cause.message || "workflow cancelled",
        endedAt: new Date().toISOString(),
      });
      throw cause;
    }
    const message = cause instanceof Error ? cause.message : String(cause);
    await persistRunStatus({
      status: "failed",
      missionRunId: input.missionRunId,
      orgId: input.orgId,
      error: { code: "workflow-error", message },
      endedAt: new Date().toISOString(),
    });
    throw cause;
  }
};
