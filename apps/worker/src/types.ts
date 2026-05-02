import type { ErrorReport } from "@orcs-to/core";
import type {
  CheckpointId,
  MissionId,
  MissionRunId,
  OrgId,
  ReceiptId,
  SandboxId,
} from "@orcs-to/core";

/**
 * Serializable mission projection passed into the workflow. The full
 * `Mission` aggregate (with `Date` fields and complex unions) is not safe
 * to serialize through Temporal payloads — only the fields the workflow
 * actually needs are forwarded, in primitive shapes.
 */
export type MissionWorkflowInput = {
  readonly missionRunId: MissionRunId;
  readonly missionId: MissionId;
  readonly orgId: OrgId;
  readonly attempt: number;
  readonly riskLevel: "low" | "medium" | "high" | "critical";
  /** Approval policy kind — drives whether the workflow checkpoints. */
  readonly approvalKind: "auto" | "manual" | "policy";
};

/** Final output of a successful workflow run. */
export type MissionWorkflowOutput = {
  readonly missionRunId: MissionRunId;
  readonly receiptId: ReceiptId;
  readonly status: "succeeded";
};

/** Activity input shapes — kept separate from workflow shapes so activity
 * authors can change implementations without touching the workflow file. */

export type AllocateSandboxInput = {
  readonly missionRunId: MissionRunId;
  readonly orgId: OrgId;
};

export type AllocateSandboxOutput = {
  readonly sandboxId: SandboxId;
};

export type DispatchAgentInput = {
  readonly missionRunId: MissionRunId;
  readonly sandboxId: SandboxId;
  readonly missionId: MissionId;
};

export type DispatchAgentOutput = {
  readonly plan: readonly string[];
  readonly summary: string;
};

export type EnforceBudgetInput = {
  readonly missionRunId: MissionRunId;
  readonly orgId: OrgId;
};

export type RecordCheckpointInput = {
  readonly missionRunId: MissionRunId;
  readonly orgId: OrgId;
  readonly sandboxId: SandboxId;
  readonly reason: string;
};

export type RecordCheckpointOutput = {
  readonly checkpointId: CheckpointId;
};

export type ProduceReceiptInput = {
  readonly missionRunId: MissionRunId;
  readonly orgId: OrgId;
  readonly missionId: MissionId;
  readonly plan: readonly string[];
  readonly summary: string;
};

export type ProduceReceiptOutput = {
  readonly receiptId: ReceiptId;
};

/**
 * Persistence transitions written by the workflow at every state change.
 * Discriminated by `status` so the activity can branch on which fields
 * are required, mirroring the `MissionRun` domain union.
 */
export type PersistRunStatusInput =
  | {
      readonly status: "queued";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly missionId: MissionId;
      readonly attempt: number;
      readonly startedAt: string;
    }
  | {
      readonly status: "running";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly sandboxId: SandboxId;
    }
  | {
      readonly status: "checkpointed";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly sandboxId: SandboxId;
      readonly checkpointId: CheckpointId;
    }
  | {
      readonly status: "succeeded";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly receiptId: ReceiptId;
      readonly endedAt: string;
    }
  | {
      readonly status: "failed";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly error: ErrorReport;
      readonly endedAt: string;
    }
  | {
      readonly status: "cancelled";
      readonly missionRunId: MissionRunId;
      readonly orgId: OrgId;
      readonly reason: string;
      readonly endedAt: string;
    };

/** Stable task queue name shared by client + worker. */
export const ORCS_TASK_QUEUE = "orcs-mission-queue";

/** Signal name the engine sends on `resume()` to unblock a checkpointed workflow. */
export const APPROVAL_RECEIVED_SIGNAL = "approval-received";
