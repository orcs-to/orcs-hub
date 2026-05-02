import type { CheckpointId, MissionId, OrgId, SandboxId, ToolId, UserId } from "./types/branded.js";

/**
 * Base error class for orcs domain errors.
 *
 * Subclasses set a stable `name` so callers can branch on `error.name`
 * across IPC and serialization boundaries. The `cause` field follows the
 * standard Error.cause convention.
 */
export class OrcsError extends Error {
  override readonly name: string = "OrcsError";

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options as ErrorOptions | undefined);
  }
}

export class MissionNotFoundError extends OrcsError {
  override readonly name = "MissionNotFoundError";
  constructor(public readonly missionId: MissionId) {
    super(`Mission not found: ${missionId}`);
  }
}

export class BudgetExceededError extends OrcsError {
  override readonly name = "BudgetExceededError";
  constructor(
    public readonly missionId: MissionId,
    public readonly limit: number,
    public readonly actual: number,
  ) {
    super(`Budget exceeded for mission ${missionId}: limit=${limit} actual=${actual}`);
  }
}

export class CheckpointPendingError extends OrcsError {
  override readonly name = "CheckpointPendingError";
  constructor(public readonly checkpointId: CheckpointId) {
    super(`Checkpoint ${checkpointId} is awaiting approval`);
  }
}

export class PolicyViolationError extends OrcsError {
  override readonly name = "PolicyViolationError";
  constructor(
    public readonly policyName: string,
    public readonly reason: string,
  ) {
    super(`Policy "${policyName}" violated: ${reason}`);
  }
}

export class SandboxAllocationError extends OrcsError {
  override readonly name = "SandboxAllocationError";
  constructor(public readonly reason: string) {
    super(`Failed to allocate sandbox: ${reason}`);
  }
}

export class SandboxNotFoundError extends OrcsError {
  override readonly name = "SandboxNotFoundError";
  constructor(public readonly sandboxId: SandboxId) {
    super(`Sandbox not found: ${sandboxId}`);
  }
}

export class ToolNotFoundError extends OrcsError {
  override readonly name = "ToolNotFoundError";
  constructor(public readonly toolId: ToolId) {
    super(`Tool not found: ${toolId}`);
  }
}

export class PermissionDeniedError extends OrcsError {
  override readonly name = "PermissionDeniedError";
  constructor(
    public readonly userId: UserId,
    public readonly action: string,
    public readonly resource: string,
  ) {
    super(`User ${userId} denied permission to ${action} on ${resource}`);
  }
}

export class TenancyViolationError extends OrcsError {
  override readonly name = "TenancyViolationError";
  constructor(
    public readonly orgId: OrgId,
    public readonly resource: string,
  ) {
    super(`Cross-tenant access blocked: org ${orgId} on ${resource}`);
  }
}
