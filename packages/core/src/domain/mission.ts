import type { ClanId, MissionId, OrcId, OrgId, UserId } from "../types/branded.js";

/**
 * Risk classification of a mission. Drives default approval policy and the
 * authority graph: a `critical` mission cannot be auto-executed regardless
 * of the assignee's permissions.
 */
export type RiskLevel = "low" | "medium" | "high" | "critical";

/**
 * Hard limits enforced by the run engine and billing provider. A mission
 * exceeding any of these emits a checkpoint or fails depending on policy.
 */
export type Budget = {
  readonly maxSpendUsd: number;
  readonly maxSandboxSeconds: number;
  readonly maxToolCalls: number;
  readonly maxWallClockSeconds: number;
};

/**
 * Approval requirement for risky steps. `auto` skips human review (only
 * legal for `low` risk). `manual` requires a named reviewer. `policy`
 * delegates to a policy engine that may approve, escalate, or reject.
 */
export type ApprovalPolicy =
  | { readonly kind: "auto" }
  | { readonly kind: "manual"; readonly reviewer: UserId | "any-org-member" }
  | { readonly kind: "policy"; readonly policyId: string };

/**
 * Where the mission is in the authority graph. A mission may be assigned
 * to a single orc, a clan (which routes via chain-of-command), or a human.
 */
export type Assignee =
  | { readonly kind: "orc"; readonly orcId: OrcId }
  | { readonly kind: "clan"; readonly clanId: ClanId }
  | { readonly kind: "human"; readonly userId: UserId };

/**
 * Coarse mission status. Fine-grained execution state lives on `MissionRun`.
 * A mission may have many runs (re-attempts after failure or cancellation).
 */
export type MissionStatus =
  | "draft"
  | "ready"
  | "running"
  | "checkpointed"
  | "succeeded"
  | "failed"
  | "cancelled";

/**
 * The atomic unit of human delegation. A mission contract: what outcome,
 * under what constraints, by whom, with what budget, reviewed how.
 */
export type Mission = {
  readonly id: MissionId;
  readonly orgId: OrgId;
  readonly title: string;
  readonly objective: string;
  readonly context: string;
  readonly constraints: readonly string[];
  readonly definitionOfDone: readonly string[];
  readonly owner: UserId;
  readonly assignee: Assignee | null;
  readonly riskLevel: RiskLevel;
  readonly budget: Budget;
  readonly deadline: Date | null;
  readonly approvalPolicy: ApprovalPolicy;
  readonly status: MissionStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
