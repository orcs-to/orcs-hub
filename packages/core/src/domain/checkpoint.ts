import type { ApprovalId, CheckpointId, MissionRunId, UserId } from "../types/branded.js";

/**
 * Why the run paused for a decision. Drives the UI summary shown to the
 * reviewer and feeds policy reasoning.
 */
export type CheckpointReason =
  | "risk-policy"
  | "budget-threshold"
  | "tool-permission"
  | "manual-pause"
  | "policy-violation"
  | "deadline-warning";

/**
 * Outcome of a checkpoint review. `pending` is the only state that means
 * the run is still blocked; everything else lets the run proceed (with
 * different behavior per outcome).
 */
export type CheckpointOutcome = "pending" | "approved" | "rejected" | "edited" | "escalated";

/**
 * Material a reviewer needs to make a decision. Refs are opaque pointers
 * (artifact IDs, log spans, diff URLs). The frontend renders by `kind`.
 */
export type Evidence = {
  readonly kind: "log" | "diff" | "tool-call" | "artifact" | "policy-trace";
  readonly summary: string;
  readonly ref: string;
};

export type Checkpoint = {
  readonly id: CheckpointId;
  readonly missionRunId: MissionRunId;
  readonly reason: CheckpointReason;
  readonly summary: string;
  readonly evidence: readonly Evidence[];
  readonly requiredReviewer: UserId | "any-org-member";
  readonly outcome: CheckpointOutcome;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
};

/**
 * One reviewer's decision on a checkpoint. A checkpoint may have multiple
 * approvals (e.g. escalated to a different reviewer after a first pass).
 * The `outcome` here cannot be `pending` — that is the checkpoint's state,
 * not a decision.
 */
export type Approval = {
  readonly id: ApprovalId;
  readonly checkpointId: CheckpointId;
  readonly approverId: UserId;
  readonly outcome: Exclude<CheckpointOutcome, "pending">;
  readonly note: string | null;
  readonly createdAt: Date;
};
