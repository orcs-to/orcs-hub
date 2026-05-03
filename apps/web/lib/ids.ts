/**
 * Local branded-id constructors for the web bundle. Mirror the helpers
 * exported from `@orcs-to/core` but avoid importing core's runtime
 * (which transitively pulls `node:crypto` via `MemoryStorageProvider`,
 * unbundleable in a client component bundle).
 *
 * The brand witnesses live in core, so the casts here resolve to the
 * same nominal types — call sites still benefit from compile-time
 * id-mixup prevention.
 */
import type {
  ApprovalId,
  ArtifactId,
  CheckpointId,
  ClanId,
  MissionId,
  MissionRunId,
  OrcId,
  OrgId,
  ReceiptId,
  SandboxId,
  SkillId,
  ToolId,
  UserId,
} from "@orcs-to/core";

export const orgId = (v: string) => v as OrgId;
export const userId = (v: string) => v as UserId;
export const missionId = (v: string) => v as MissionId;
export const missionRunId = (v: string) => v as MissionRunId;
export const orcId = (v: string) => v as OrcId;
export const clanId = (v: string) => v as ClanId;
export const sandboxId = (v: string) => v as SandboxId;
export const checkpointId = (v: string) => v as CheckpointId;
export const approvalId = (v: string) => v as ApprovalId;
export const receiptId = (v: string) => v as ReceiptId;
export const artifactId = (v: string) => v as ArtifactId;
export const skillId = (v: string) => v as SkillId;
export const toolId = (v: string) => v as ToolId;
