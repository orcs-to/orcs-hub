/**
 * Branded primitive helpers.
 *
 * Branded types prevent ID-mixup at compile time without runtime overhead.
 * `MissionId` and `OrcId` are both `string` at runtime, but the compiler
 * treats them as distinct, so `assignOrc({ missionId: orcId })` fails to
 * compile.
 *
 * Construction helpers cast at the boundary; trust them only on inputs you
 * have already validated as opaque IDs (DB rows, HTTP path params).
 */

declare const __brand: unique symbol;

export type Brand<T, B extends string> = T & { readonly [__brand]: B };

export type OrgId = Brand<string, "OrgId">;
export type UserId = Brand<string, "UserId">;
export type MembershipId = Brand<string, "MembershipId">;
export type MissionId = Brand<string, "MissionId">;
export type MissionRunId = Brand<string, "MissionRunId">;
export type OrcId = Brand<string, "OrcId">;
export type ClanId = Brand<string, "ClanId">;
export type SkillId = Brand<string, "SkillId">;
export type ToolId = Brand<string, "ToolId">;
export type ToolCredentialId = Brand<string, "ToolCredentialId">;
export type SandboxId = Brand<string, "SandboxId">;
export type CheckpointId = Brand<string, "CheckpointId">;
export type ApprovalId = Brand<string, "ApprovalId">;
export type ReceiptId = Brand<string, "ReceiptId">;
export type ArtifactId = Brand<string, "ArtifactId">;
export type AuditEventId = Brand<string, "AuditEventId">;
export type UsageEventId = Brand<string, "UsageEventId">;

/**
 * Cast a string to a branded ID. Use only at trust boundaries (DB rows,
 * authenticated HTTP path params). Never cast user-controlled input without
 * validating it is a well-formed opaque ID first.
 */
export const orgId = (v: string): OrgId => v as OrgId;
export const userId = (v: string): UserId => v as UserId;
export const membershipId = (v: string): MembershipId => v as MembershipId;
export const missionId = (v: string): MissionId => v as MissionId;
export const missionRunId = (v: string): MissionRunId => v as MissionRunId;
export const orcId = (v: string): OrcId => v as OrcId;
export const clanId = (v: string): ClanId => v as ClanId;
export const skillId = (v: string): SkillId => v as SkillId;
export const toolId = (v: string): ToolId => v as ToolId;
export const toolCredentialId = (v: string): ToolCredentialId => v as ToolCredentialId;
export const sandboxId = (v: string): SandboxId => v as SandboxId;
export const checkpointId = (v: string): CheckpointId => v as CheckpointId;
export const approvalId = (v: string): ApprovalId => v as ApprovalId;
export const receiptId = (v: string): ReceiptId => v as ReceiptId;
export const artifactId = (v: string): ArtifactId => v as ArtifactId;
export const auditEventId = (v: string): AuditEventId => v as AuditEventId;
export const usageEventId = (v: string): UsageEventId => v as UsageEventId;
