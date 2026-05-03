import type {
  ApprovalResponse,
  CheckpointResponse,
  ClanResponse,
  MissionResponse,
  MissionRunResponse,
  OrcResponse,
  ReceiptResponse,
  RunEventResponse,
} from "./schemas.js";

/**
 * Mappers that turn Drizzle row shapes into the wire-stable response
 * shapes declared in `schemas.ts`. Application-level invariants
 * (defaulting nullable JSONB to `[]`, normalizing dates to ISO strings)
 * live here. Routes never touch raw rows.
 */

export type MissionRowLike = {
  id: string;
  orgId: string;
  title: string;
  objective: string;
  context: string;
  constraints: readonly string[];
  definitionOfDone: readonly string[];
  ownerId: string;
  assignee: unknown;
  riskLevel: string;
  budgetMaxSpendUsd: number;
  budgetMaxSandboxSeconds: number;
  budgetMaxToolCalls: number;
  budgetMaxWallClockSeconds: number;
  deadline: Date | null;
  approvalPolicy: unknown;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

export const rowToMission = (row: MissionRowLike): MissionResponse => ({
  id: row.id,
  orgId: row.orgId,
  title: row.title,
  objective: row.objective,
  context: row.context,
  constraints: [...row.constraints],
  definitionOfDone: [...row.definitionOfDone],
  owner: row.ownerId,
  assignee: row.assignee as MissionResponse["assignee"],
  riskLevel: row.riskLevel as MissionResponse["riskLevel"],
  budget: {
    maxSpendUsd: row.budgetMaxSpendUsd,
    maxSandboxSeconds: row.budgetMaxSandboxSeconds,
    maxToolCalls: row.budgetMaxToolCalls,
    maxWallClockSeconds: row.budgetMaxWallClockSeconds,
  },
  deadline: row.deadline ? row.deadline.toISOString() : null,
  approvalPolicy: row.approvalPolicy as MissionResponse["approvalPolicy"],
  status: row.status as MissionResponse["status"],
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export type MissionRunRowLike = {
  id: string;
  missionId: string;
  attempt: number;
  status: string;
  sandboxId: string | null;
  checkpointId: string | null;
  receiptId: string | null;
  error: { code: string; message: string; stack?: string } | null;
  cancelReason: string | null;
  startedAt: Date;
  endedAt: Date | null;
};

export const rowToMissionRun = (row: MissionRunRowLike): MissionRunResponse => ({
  id: row.id,
  missionId: row.missionId,
  attempt: row.attempt,
  status: row.status as MissionRunResponse["status"],
  sandboxId: row.sandboxId,
  checkpointId: row.checkpointId,
  receiptId: row.receiptId,
  error: row.error
    ? {
        code: row.error.code,
        message: row.error.message,
        ...(row.error.stack !== undefined ? { stack: row.error.stack } : {}),
      }
    : null,
  cancelReason: row.cancelReason,
  startedAt: row.startedAt.toISOString(),
  endedAt: row.endedAt ? row.endedAt.toISOString() : null,
});

export type CheckpointRowLike = {
  id: string;
  missionRunId: string;
  reason: string;
  summary: string;
  evidence: readonly { kind: string; summary: string; ref: string }[];
  requiredReviewer: string;
  outcome: string;
  resolvedAt: Date | null;
  createdAt: Date;
};

export const rowToCheckpoint = (row: CheckpointRowLike): CheckpointResponse => ({
  id: row.id,
  missionRunId: row.missionRunId,
  reason: row.reason as CheckpointResponse["reason"],
  summary: row.summary,
  evidence: row.evidence.map((e) => ({
    kind: e.kind as CheckpointResponse["evidence"][number]["kind"],
    summary: e.summary,
    ref: e.ref,
  })),
  requiredReviewer: row.requiredReviewer,
  outcome: row.outcome as CheckpointResponse["outcome"],
  resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  createdAt: row.createdAt.toISOString(),
});

export type ApprovalRowLike = {
  id: string;
  checkpointId: string;
  approverId: string;
  outcome: string;
  note: string | null;
  createdAt: Date;
};

export const rowToApproval = (row: ApprovalRowLike): ApprovalResponse => ({
  id: row.id,
  checkpointId: row.checkpointId,
  approverId: row.approverId,
  outcome: row.outcome as ApprovalResponse["outcome"],
  note: row.note,
  createdAt: row.createdAt.toISOString(),
});

export type ReceiptRowLike = {
  id: string;
  orgId: string;
  missionId: string;
  missionRunId: string;
  plan: readonly string[];
  actions: readonly {
    kind: string;
    summary: string;
    at: Date | string;
    ref?: string;
  }[];
  artifactIds: readonly string[];
  approvalIds: readonly string[];
  costs: {
    modelTokensInput: number;
    modelTokensOutput: number;
    modelCostUsd: number;
    sandboxSeconds: number;
    sandboxCostUsd: number;
    toolCalls: number;
    storageBytes: number;
    totalUsd: number;
  };
  risks: readonly string[];
  finalAnswer: string;
  authoredBy: string;
  createdAt: Date;
};

export const rowToReceipt = (row: ReceiptRowLike): ReceiptResponse => ({
  id: row.id,
  orgId: row.orgId,
  missionId: row.missionId,
  missionRunId: row.missionRunId,
  plan: [...row.plan],
  actions: row.actions.map((a) => ({
    kind: a.kind as ReceiptResponse["actions"][number]["kind"],
    summary: a.summary,
    at: a.at instanceof Date ? a.at.toISOString() : a.at,
    ...(a.ref !== undefined ? { ref: a.ref } : {}),
  })),
  artifactIds: [...row.artifactIds],
  approvalIds: [...row.approvalIds],
  costs: { ...row.costs },
  risks: [...row.risks],
  finalAnswer: row.finalAnswer,
  authoredBy: row.authoredBy,
  createdAt: row.createdAt.toISOString(),
});

export type ClanRowLike = {
  id: string;
  orgId: string;
  name: string;
  purpose: string;
  members: readonly string[];
  chainOfCommand: unknown;
  escalationPolicy: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export const rowToClan = (row: ClanRowLike): ClanResponse => ({
  id: row.id,
  orgId: row.orgId,
  name: row.name,
  purpose: row.purpose,
  members: [...row.members],
  chainOfCommand: row.chainOfCommand as ClanResponse["chainOfCommand"],
  escalationPolicy: row.escalationPolicy as ClanResponse["escalationPolicy"],
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export type OrcRowLike = {
  id: string;
  orgId: string;
  name: string;
  role: string;
  runtime: string;
  clanId: string | null;
  capabilities: readonly string[];
  toolIds: readonly string[];
  skillIds: readonly string[];
  permissions: readonly string[];
  memoryScope: string;
  costModel: { estimatedCostPerMissionUsd: number; billingUnit: string };
  createdAt: Date;
  updatedAt: Date;
};

export const rowToOrc = (row: OrcRowLike): OrcResponse => ({
  id: row.id,
  orgId: row.orgId,
  name: row.name,
  role: row.role,
  runtime: row.runtime as OrcResponse["runtime"],
  clanId: row.clanId,
  capabilities: [...row.capabilities],
  toolIds: [...row.toolIds],
  skillIds: [...row.skillIds],
  permissions: [...row.permissions],
  memoryScope: row.memoryScope as OrcResponse["memoryScope"],
  costModel: {
    estimatedCostPerMissionUsd: row.costModel.estimatedCostPerMissionUsd,
    billingUnit: row.costModel.billingUnit as OrcResponse["costModel"]["billingUnit"],
  },
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * `audit_events` row shape relevant to mission run events. The `action`
 * string maps to `RunEngineEvent.kind` via the convention
 * `mission_run.<kind>`. Kind-specific fields ride the `payload` JSONB.
 */
export type RunEventRowLike = {
  id: string;
  action: string;
  payload: Record<string, unknown>;
  resource: string;
  at: Date;
};

const KNOWN_EVENT_KINDS = new Set(["started", "checkpoint", "completed", "failed", "cancelled"]);

const inferEventKind = (action: string): RunEventResponse["kind"] | null => {
  // Convention: actions are stable strings like "mission_run.started",
  // "mission_run.checkpoint", etc. We accept either the dotted form or
  // the bare kind so callers writing audit rows have flexibility.
  const tail = action.includes(".") ? action.split(".").slice(-1)[0] : action;
  if (tail && KNOWN_EVENT_KINDS.has(tail)) {
    return tail as RunEventResponse["kind"];
  }
  return null;
};

const extractMissionRunId = (resource: string, payload: Record<string, unknown>): string => {
  if (resource.startsWith("mission_run:")) {
    return resource.slice("mission_run:".length);
  }
  const candidate = payload["missionRunId"];
  return typeof candidate === "string" ? candidate : "";
};

/**
 * Convert an `audit_events` row into the wire `RunEvent` shape. Returns
 * `null` if the row's action does not look like a run lifecycle event;
 * the route filters those out so unrelated audit rows do not bleed
 * through.
 */
export const rowToRunEvent = (row: RunEventRowLike): RunEventResponse | null => {
  const kind = inferEventKind(row.action);
  if (!kind) return null;
  const missionRunId = extractMissionRunId(row.resource, row.payload);
  const base: RunEventResponse = {
    kind,
    missionRunId,
    at: row.at.toISOString(),
  };
  const checkpointId = row.payload["checkpointId"];
  if (typeof checkpointId === "string") {
    return { ...base, checkpointId };
  }
  const receiptId = row.payload["receiptId"];
  if (typeof receiptId === "string") {
    return { ...base, receiptId };
  }
  const reason = row.payload["reason"];
  if (typeof reason === "string") {
    return { ...base, reason };
  }
  const errorPayload = row.payload["error"];
  if (errorPayload && typeof errorPayload === "object") {
    const e = errorPayload as { code?: unknown; message?: unknown; stack?: unknown };
    if (typeof e.code === "string" && typeof e.message === "string") {
      return {
        ...base,
        error: {
          code: e.code,
          message: e.message,
          ...(typeof e.stack === "string" ? { stack: e.stack } : {}),
        },
      };
    }
  }
  return base;
};
