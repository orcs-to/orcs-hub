import { describe, expect, it } from "vitest";
import {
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
import { checkpointId, missionId, orgId, sandboxId, toolId, userId } from "./types/branded.js";

describe("orcs errors", () => {
  it("OrcsError is the common base", () => {
    const e = new MissionNotFoundError(missionId("m1"));
    expect(e).toBeInstanceOf(OrcsError);
    expect(e).toBeInstanceOf(Error);
  });

  it("each error has a stable name", () => {
    expect(new MissionNotFoundError(missionId("m1")).name).toBe("MissionNotFoundError");
    expect(new BudgetExceededError(missionId("m1"), 100, 200).name).toBe("BudgetExceededError");
    expect(new CheckpointPendingError(checkpointId("c1")).name).toBe("CheckpointPendingError");
    expect(new PolicyViolationError("p", "r").name).toBe("PolicyViolationError");
    expect(new SandboxAllocationError("oom").name).toBe("SandboxAllocationError");
    expect(new SandboxNotFoundError(sandboxId("s1")).name).toBe("SandboxNotFoundError");
    expect(new ToolNotFoundError(toolId("t1")).name).toBe("ToolNotFoundError");
    expect(new PermissionDeniedError(userId("u1"), "delete", "mission").name).toBe(
      "PermissionDeniedError",
    );
    expect(new TenancyViolationError(orgId("o1"), "mission/m1").name).toBe("TenancyViolationError");
  });

  it("message includes context", () => {
    expect(new MissionNotFoundError(missionId("msn_42")).message).toContain("msn_42");
    expect(new BudgetExceededError(missionId("msn_1"), 10, 99).message).toContain("99");
  });

  it("preserves cause when provided", () => {
    const cause = new Error("upstream");
    const e = new OrcsError("wrap", { cause });
    expect(e.cause).toBe(cause);
  });
});
