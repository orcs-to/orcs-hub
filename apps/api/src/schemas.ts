import { z } from "@hono/zod-openapi";

/**
 * Shared zod schemas for the mission/checkpoint/receipt API surface.
 *
 * Every schema is registered via `.openapi(...)` so it appears as a
 * named component in the generated OpenAPI document. Request/response
 * shapes that share substructure (e.g. `MissionResponse` reusing
 * `BudgetSchema`) use the same source of truth — no parallel hand-rolled
 * type for clients to drift against.
 */

const isoDate = z.string().datetime({ offset: true });

export const RiskLevelSchema = z.enum(["low", "medium", "high", "critical"]).openapi("RiskLevel");

export const MissionStatusSchema = z
  .enum(["draft", "ready", "running", "checkpointed", "succeeded", "failed", "cancelled"])
  .openapi("MissionStatus");

export const MissionRunStatusSchema = z
  .enum(["queued", "running", "checkpointed", "succeeded", "failed", "cancelled"])
  .openapi("MissionRunStatus");

export const CheckpointReasonSchema = z
  .enum([
    "risk-policy",
    "budget-threshold",
    "tool-permission",
    "manual-pause",
    "policy-violation",
    "deadline-warning",
  ])
  .openapi("CheckpointReason");

export const CheckpointOutcomeSchema = z
  .enum(["pending", "approved", "rejected", "edited", "escalated"])
  .openapi("CheckpointOutcome");

export const BudgetSchema = z
  .object({
    maxSpendUsd: z.number().int().nonnegative(),
    maxSandboxSeconds: z.number().int().nonnegative(),
    maxToolCalls: z.number().int().nonnegative(),
    maxWallClockSeconds: z.number().int().nonnegative(),
  })
  .openapi("Budget");

export const ApprovalPolicySchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("auto") }),
    z.object({
      kind: z.literal("manual"),
      reviewer: z.string().min(1),
    }),
    z.object({
      kind: z.literal("policy"),
      policyId: z.string().min(1),
    }),
  ])
  .openapi("ApprovalPolicy");

export const AssigneeSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("orc"), orcId: z.string().min(1) }),
    z.object({ kind: z.literal("clan"), clanId: z.string().min(1) }),
    z.object({ kind: z.literal("human"), userId: z.string().min(1) }),
  ])
  .openapi("Assignee");

export const EvidenceSchema = z
  .object({
    kind: z.enum(["log", "diff", "tool-call", "artifact", "policy-trace"]),
    summary: z.string(),
    ref: z.string(),
  })
  .openapi("Evidence");

export const CreateMissionRequestSchema = z
  .object({
    title: z.string().min(1).max(200),
    objective: z.string().min(1).max(4000),
    context: z.string().max(8000).default(""),
    constraints: z.array(z.string()).default([]),
    definitionOfDone: z.array(z.string().min(1)).min(1),
    riskLevel: RiskLevelSchema,
    budget: BudgetSchema,
    approvalPolicy: ApprovalPolicySchema,
    deadline: isoDate.optional(),
    assignee: AssigneeSchema.optional(),
  })
  .openapi("CreateMissionRequest");

export const MissionResponseSchema = z
  .object({
    id: z.string(),
    orgId: z.string(),
    title: z.string(),
    objective: z.string(),
    context: z.string(),
    constraints: z.array(z.string()),
    definitionOfDone: z.array(z.string()),
    owner: z.string(),
    assignee: AssigneeSchema.nullable(),
    riskLevel: RiskLevelSchema,
    budget: BudgetSchema,
    deadline: isoDate.nullable(),
    approvalPolicy: ApprovalPolicySchema,
    status: MissionStatusSchema,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .openapi("Mission");

export const ListMissionsQuerySchema = z
  .object({
    status: MissionStatusSchema.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .openapi("ListMissionsQuery");

export const ListMissionsResponseSchema = z
  .object({
    items: z.array(MissionResponseSchema),
    total: z.number().int().nonnegative(),
    limit: z.number().int(),
    offset: z.number().int(),
  })
  .openapi("ListMissionsResponse");

export const MissionRunResponseSchema = z
  .object({
    id: z.string(),
    missionId: z.string(),
    attempt: z.number().int(),
    status: MissionRunStatusSchema,
    sandboxId: z.string().nullable(),
    checkpointId: z.string().nullable(),
    receiptId: z.string().nullable(),
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        stack: z.string().optional(),
      })
      .nullable(),
    cancelReason: z.string().nullable(),
    startedAt: isoDate,
    endedAt: isoDate.nullable(),
  })
  .openapi("MissionRun");

export const ListMissionRunsResponseSchema = z
  .object({
    items: z.array(MissionRunResponseSchema),
  })
  .openapi("ListMissionRunsResponse");

export const StartMissionResponseSchema = z
  .object({
    missionRunId: z.string(),
    status: MissionStatusSchema,
  })
  .openapi("StartMissionResponse");

export const CancelMissionRequestSchema = z
  .object({
    reason: z.string().min(1).max(500).default("operator-cancel"),
  })
  .openapi("CancelMissionRequest");

export const CancelMissionResponseSchema = z
  .object({
    status: MissionStatusSchema,
  })
  .openapi("CancelMissionResponse");

export const CheckpointResponseSchema = z
  .object({
    id: z.string(),
    missionRunId: z.string(),
    reason: CheckpointReasonSchema,
    summary: z.string(),
    evidence: z.array(EvidenceSchema),
    requiredReviewer: z.string(),
    outcome: CheckpointOutcomeSchema,
    resolvedAt: isoDate.nullable(),
    createdAt: isoDate,
  })
  .openapi("Checkpoint");

export const ListCheckpointsResponseSchema = z
  .object({
    items: z.array(CheckpointResponseSchema),
  })
  .openapi("ListCheckpointsResponse");

export const CheckpointDecisionRequestSchema = z
  .object({
    note: z.string().max(2000).optional(),
  })
  .openapi("CheckpointDecisionRequest");

export const ApprovalResponseSchema = z
  .object({
    id: z.string(),
    checkpointId: z.string(),
    approverId: z.string(),
    outcome: z.enum(["approved", "rejected", "edited", "escalated"]),
    note: z.string().nullable(),
    createdAt: isoDate,
  })
  .openapi("Approval");

export const ReceiptActionSchema = z
  .object({
    kind: z.enum([
      "tool-call",
      "sandbox-exec",
      "model-call",
      "checkpoint",
      "approval",
      "artifact-emit",
    ]),
    summary: z.string(),
    at: isoDate,
    ref: z.string().optional(),
  })
  .openapi("ReceiptAction");

export const CostBreakdownSchema = z
  .object({
    modelTokensInput: z.number().int().nonnegative(),
    modelTokensOutput: z.number().int().nonnegative(),
    modelCostUsd: z.number().nonnegative(),
    sandboxSeconds: z.number().int().nonnegative(),
    sandboxCostUsd: z.number().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    storageBytes: z.number().int().nonnegative(),
    totalUsd: z.number().nonnegative(),
  })
  .openapi("CostBreakdown");

export const ReceiptResponseSchema = z
  .object({
    id: z.string(),
    orgId: z.string(),
    missionId: z.string(),
    missionRunId: z.string(),
    plan: z.array(z.string()),
    actions: z.array(ReceiptActionSchema),
    artifactIds: z.array(z.string()),
    approvalIds: z.array(z.string()),
    costs: CostBreakdownSchema,
    risks: z.array(z.string()),
    finalAnswer: z.string(),
    authoredBy: z.string(),
    createdAt: isoDate,
  })
  .openapi("Receipt");

export const ErrorResponseSchema = z
  .object({
    error: z.string(),
    reason: z.string().optional(),
  })
  .openapi("ErrorResponse");

export const ListApprovalsResponseSchema = z
  .object({
    items: z.array(ApprovalResponseSchema),
  })
  .openapi("ListApprovalsResponse");

export const OrcRuntimeSchema = z
  .enum([
    "claude-code",
    "claude-agent-sdk",
    "openai-codex",
    "openai-agents-sdk",
    "openhands",
    "langgraph",
    "crewai",
    "mastra",
    "mcp-server",
    "shell-script",
    "human",
  ])
  .openapi("OrcRuntime");

export const OrcCostModelSchema = z
  .object({
    estimatedCostPerMissionUsd: z.number().nonnegative(),
    billingUnit: z.enum(["per-token", "per-second", "per-call", "fixed"]),
  })
  .openapi("OrcCostModel");

export const OrcMemoryScopeSchema = z
  .enum(["ephemeral", "mission", "clan", "org"])
  .openapi("OrcMemoryScope");

export const OrcResponseSchema = z
  .object({
    id: z.string(),
    orgId: z.string(),
    name: z.string(),
    role: z.string(),
    runtime: OrcRuntimeSchema,
    clanId: z.string().nullable(),
    capabilities: z.array(z.string()),
    toolIds: z.array(z.string()),
    skillIds: z.array(z.string()),
    permissions: z.array(z.string()),
    memoryScope: OrcMemoryScopeSchema,
    costModel: OrcCostModelSchema,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .openapi("Orc");

export const ListOrcsResponseSchema = z
  .object({
    items: z.array(OrcResponseSchema),
  })
  .openapi("ListOrcsResponse");

export const ChainOfCommandSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("hierarchical"), leader: z.string().min(1) }),
    z.object({ kind: z.literal("mesh") }),
    z.object({ kind: z.literal("pipeline"), order: z.array(z.string().min(1)) }),
  ])
  .openapi("ChainOfCommand");

export const EscalationPolicySchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("fail-fast") }),
    z.object({ kind: z.literal("escalate-to-leader") }),
    z.object({ kind: z.literal("escalate-to-user"), userId: z.string().min(1) }),
  ])
  .openapi("EscalationPolicy");

export const ClanResponseSchema = z
  .object({
    id: z.string(),
    orgId: z.string(),
    name: z.string(),
    purpose: z.string(),
    members: z.array(z.string()),
    chainOfCommand: ChainOfCommandSchema,
    escalationPolicy: EscalationPolicySchema,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .openapi("Clan");

export const ListClansResponseSchema = z
  .object({
    items: z.array(ClanResponseSchema),
  })
  .openapi("ListClansResponse");

export const ListReceiptsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
    since: isoDate.optional(),
  })
  .openapi("ListReceiptsQuery");

export const ListReceiptsResponseSchema = z
  .object({
    items: z.array(ReceiptResponseSchema),
    total: z.number().int().nonnegative(),
    limit: z.number().int(),
    offset: z.number().int(),
  })
  .openapi("ListReceiptsResponse");

/**
 * Wire shape for a single run lifecycle event. Backed by `audit_events`
 * rows whose `resource` matches `mission_run:<runId>`. The `kind` field
 * mirrors the `RunEngineEvent` discriminated union; kind-specific
 * payload fields ride along as optional properties.
 */
export const RunEventResponseSchema = z
  .object({
    kind: z.enum(["started", "checkpoint", "completed", "failed", "cancelled"]),
    missionRunId: z.string(),
    at: isoDate,
    checkpointId: z.string().optional(),
    receiptId: z.string().optional(),
    reason: z.string().optional(),
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        stack: z.string().optional(),
      })
      .optional(),
  })
  .openapi("RunEvent");

export const ListRunEventsResponseSchema = z
  .object({
    items: z.array(RunEventResponseSchema),
  })
  .openapi("ListRunEventsResponse");

export type CreateMissionRequest = z.infer<typeof CreateMissionRequestSchema>;
export type MissionResponse = z.infer<typeof MissionResponseSchema>;
export type MissionRunResponse = z.infer<typeof MissionRunResponseSchema>;
export type CheckpointResponse = z.infer<typeof CheckpointResponseSchema>;
export type ApprovalResponse = z.infer<typeof ApprovalResponseSchema>;
export type ReceiptResponse = z.infer<typeof ReceiptResponseSchema>;
export type OrcResponse = z.infer<typeof OrcResponseSchema>;
export type ClanResponse = z.infer<typeof ClanResponseSchema>;
export type RunEventResponse = z.infer<typeof RunEventResponseSchema>;

export { z };
