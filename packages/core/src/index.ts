// Branded ID types and constructors.
export type {
  ApprovalId,
  ArtifactId,
  AuditEventId,
  Brand,
  CheckpointId,
  ClanId,
  MembershipId,
  MissionId,
  MissionRunId,
  OrcId,
  OrgId,
  ReceiptId,
  SandboxId,
  SkillId,
  ToolCredentialId,
  ToolId,
  UsageEventId,
  UserId,
} from "./types/branded.js";
export {
  approvalId,
  artifactId,
  auditEventId,
  checkpointId,
  clanId,
  membershipId,
  missionId,
  missionRunId,
  orcId,
  orgId,
  receiptId,
  sandboxId,
  skillId,
  toolCredentialId,
  toolId,
  usageEventId,
  userId,
} from "./types/branded.js";

// Result type for expected failures.
export type { Result } from "./types/result.js";
export { ok, err, isOk, isErr, unwrap, mapOk, mapErr } from "./types/result.js";

// Domain errors.
export {
  BudgetExceededError,
  CheckpointPendingError,
  MissionNotFoundError,
  OrcsError,
  PermissionDeniedError,
  PolicyViolationError,
  SandboxAllocationError,
  SandboxNotFoundError,
  TenancyViolationError,
  ToolNotFoundError,
} from "./errors.js";

// Domain primitives.
export type {
  ApprovalPolicy,
  Assignee,
  Budget,
  Mission,
  MissionStatus,
  RiskLevel,
} from "./domain/mission.js";
export type { ErrorReport, MissionRun, MissionRunStatus } from "./domain/mission-run.js";
export type {
  Approval,
  Checkpoint,
  CheckpointOutcome,
  CheckpointReason,
  Evidence,
} from "./domain/checkpoint.js";
export type { CostBreakdown, Receipt, ReceiptAction } from "./domain/receipt.js";
export type { Orc, OrcCostModel, OrcRuntime } from "./domain/orc.js";
export type { ChainOfCommand, Clan, EscalationPolicy } from "./domain/clan.js";
export type { Skill, SkillExample } from "./domain/skill.js";
export type { Tool, ToolCredential, ToolProtocol, ToolRiskClass } from "./domain/tool.js";
export type {
  NetworkPolicy,
  Sandbox,
  SandboxRuntimeKind,
  SandboxState,
} from "./domain/sandbox.js";
