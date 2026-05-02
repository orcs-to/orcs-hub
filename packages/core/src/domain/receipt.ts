import type {
  ApprovalId,
  ArtifactId,
  MissionId,
  MissionRunId,
  OrgId,
  ReceiptId,
  UserId,
} from "../types/branded.js";

/**
 * Final cost ledger for a mission run. Aggregated from `usage_events`
 * emitted during execution. Currency is USD across all fields for v0;
 * a multi-currency BillingProvider will extend this in a later track.
 */
export type CostBreakdown = {
  readonly modelTokensInput: number;
  readonly modelTokensOutput: number;
  readonly modelCostUsd: number;
  readonly sandboxSeconds: number;
  readonly sandboxCostUsd: number;
  readonly toolCalls: number;
  readonly storageBytes: number;
  readonly totalUsd: number;
};

/**
 * Anything the orc did that ended up in the receipt. Discriminated for
 * downstream filtering ("show me the tool calls" / "show me the diffs").
 * Refs are opaque pointers to the underlying artifact, log span, or trace.
 */
export type ReceiptAction = {
  readonly kind:
    | "tool-call"
    | "sandbox-exec"
    | "model-call"
    | "checkpoint"
    | "approval"
    | "artifact-emit";
  readonly summary: string;
  readonly at: Date;
  readonly ref?: string;
};

/**
 * The trust artifact for a completed mission. Mirrors the role of a Pull
 * Request in a code workflow: a reviewable bundle of plan, actions, costs,
 * approvals, and the final outcome. The receipt is the unit of audit.
 *
 * Every field is deliberately required (no optional substantive content)
 * — an incomplete receipt is a bug, not a degraded state.
 */
export type Receipt = {
  readonly id: ReceiptId;
  readonly orgId: OrgId;
  readonly missionId: MissionId;
  readonly missionRunId: MissionRunId;
  readonly plan: readonly string[];
  readonly actions: readonly ReceiptAction[];
  readonly artifactIds: readonly ArtifactId[];
  readonly approvalIds: readonly ApprovalId[];
  readonly costs: CostBreakdown;
  readonly risks: readonly string[];
  readonly finalAnswer: string;
  readonly createdAt: Date;
  readonly authoredBy: UserId | "system";
};
