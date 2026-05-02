import type {
  CheckpointId,
  MissionId,
  MissionRunId,
  ReceiptId,
  SandboxId,
} from "../types/branded.js";

/**
 * Structured error report attached to failed mission runs.
 * `code` is a stable machine identifier; `message` is human-facing.
 */
export type ErrorReport = {
  readonly code: string;
  readonly message: string;
  readonly stack?: string;
};

type MissionRunBase = {
  readonly id: MissionRunId;
  readonly missionId: MissionId;
  readonly attempt: number;
  readonly startedAt: Date;
};

/**
 * Execution attempt of a mission. Discriminated by `status` so that fields
 * only valid for a given status (sandboxId, receiptId, error) are
 * compile-time guaranteed present when expected and absent otherwise.
 */
export type MissionRun =
  | (MissionRunBase & { readonly status: "queued" })
  | (MissionRunBase & {
      readonly status: "running";
      readonly sandboxId: SandboxId;
    })
  | (MissionRunBase & {
      readonly status: "checkpointed";
      readonly sandboxId: SandboxId;
      readonly checkpointId: CheckpointId;
    })
  | (MissionRunBase & {
      readonly status: "succeeded";
      readonly receiptId: ReceiptId;
      readonly endedAt: Date;
    })
  | (MissionRunBase & {
      readonly status: "failed";
      readonly error: ErrorReport;
      readonly endedAt: Date;
    })
  | (MissionRunBase & {
      readonly status: "cancelled";
      readonly reason: string;
      readonly endedAt: Date;
    });

export type MissionRunStatus = MissionRun["status"];
