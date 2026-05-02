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

// Sacred provider interfaces.
export type {
  RunEngine,
  RunEngineCancelFailure,
  RunEngineEvent,
  RunEngineResumeFailure,
  RunEngineStartFailure,
} from "./providers/run-engine.js";
export type {
  CreateSandboxFailure,
  CreateSandboxInput,
  DownloadFailure,
  ExecFailure,
  ExecResult,
  SandboxProvider,
  SandboxSnapshot,
  SnapshotFailure,
} from "./providers/sandbox-provider.js";
export type {
  AgentAdapter,
  AgentCapabilities,
  AgentEvent,
  DispatchInput,
} from "./providers/agent-adapter.js";
export type { InvokeFailure, InvokeInput, ToolProvider } from "./providers/tool-provider.js";
export type {
  AuthProvider,
  Membership,
  ResolveSessionFailure,
  Role,
  Session,
  SessionToken,
} from "./providers/auth-provider.js";
export type {
  BillingProvider,
  BudgetExceeded,
  SpendQuery,
  SpendSummary,
  UsageEvent,
  UsageEventKind,
} from "./providers/billing-provider.js";
export type {
  GetResult,
  PutInput,
  SignedUrl,
  SignFailure,
  StorageFailure,
  StorageProvider,
  StoredArtifact,
} from "./providers/storage-provider.js";
export type {
  Attrs,
  AttrValue,
  MetricInput,
  Span,
  SpanContext,
  SpanInput,
  TelemetryEventInput,
  TelemetryProvider,
} from "./providers/telemetry-provider.js";

// Contract test suites — used by adapter packages to self-verify.
export { runRunEngineContract } from "./providers/__contracts__/run-engine.contract.js";
export { runSandboxProviderContract } from "./providers/__contracts__/sandbox-provider.contract.js";
export { runAgentAdapterContract } from "./providers/__contracts__/agent-adapter.contract.js";
export { runToolProviderContract } from "./providers/__contracts__/tool-provider.contract.js";
export { runAuthProviderContract } from "./providers/__contracts__/auth-provider.contract.js";
export { runBillingProviderContract } from "./providers/__contracts__/billing-provider.contract.js";
export { runStorageProviderContract } from "./providers/__contracts__/storage-provider.contract.js";
export { runTelemetryProviderContract } from "./providers/__contracts__/telemetry-provider.contract.js";

// No-op / reference implementations — used as defaults and in tests.
export { NoopRunEngine } from "./providers/__noop__/noop-run-engine.js";
export { NoopSandboxProvider } from "./providers/__noop__/noop-sandbox-provider.js";
export { NoopAgentAdapter } from "./providers/__noop__/noop-agent-adapter.js";
export { NoopToolProvider } from "./providers/__noop__/noop-tool-provider.js";
export { NoopAuthProvider } from "./providers/__noop__/noop-auth-provider.js";
export { NoopBillingProvider } from "./providers/__noop__/noop-billing-provider.js";
export { MemoryStorageProvider } from "./providers/__noop__/memory-storage-provider.js";
export { StdoutTelemetryProvider } from "./providers/__noop__/stdout-telemetry-provider.js";
