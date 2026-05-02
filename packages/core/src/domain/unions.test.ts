import { describe, expect, it } from "vitest";
import type { CheckpointOutcome } from "./checkpoint.js";
import type { MissionRun } from "./mission-run.js";
import type { Assignee, MissionStatus } from "./mission.js";

/**
 * These tests prove our discriminated unions are exhaustive. If a new
 * variant is added without updating the relevant matcher, the `never`
 * branch fails to compile — that is the signal.
 */

const exhaustive = (_: never): never => {
  throw new Error("non-exhaustive match");
};

describe("MissionStatus is exhaustive", () => {
  it("matches every status", () => {
    const describe = (s: MissionStatus): string => {
      switch (s) {
        case "draft":
          return "d";
        case "ready":
          return "r";
        case "running":
          return "x";
        case "checkpointed":
          return "c";
        case "succeeded":
          return "s";
        case "failed":
          return "f";
        case "cancelled":
          return "k";
        default:
          return exhaustive(s);
      }
    };
    expect(describe("draft")).toBe("d");
    expect(describe("succeeded")).toBe("s");
  });
});

describe("CheckpointOutcome is exhaustive", () => {
  it("matches every outcome", () => {
    const describe = (o: CheckpointOutcome): string => {
      switch (o) {
        case "pending":
          return "p";
        case "approved":
          return "a";
        case "rejected":
          return "r";
        case "edited":
          return "e";
        case "escalated":
          return "x";
        default:
          return exhaustive(o);
      }
    };
    expect(describe("pending")).toBe("p");
    expect(describe("escalated")).toBe("x");
  });
});

describe("MissionRun status union is exhaustive", () => {
  it("matches every status with status-specific fields", () => {
    const describeRun = (r: MissionRun): string => {
      switch (r.status) {
        case "queued":
          return `queued ${r.id}`;
        case "running":
          return `running ${r.sandboxId}`;
        case "checkpointed":
          return `checkpointed ${r.checkpointId}`;
        case "succeeded":
          return `succeeded ${r.receiptId}`;
        case "failed":
          return `failed ${r.error.code}`;
        case "cancelled":
          return `cancelled ${r.reason}`;
        default:
          return exhaustive(r);
      }
    };
    void describeRun;
    expect(true).toBe(true);
  });
});

describe("Assignee union is exhaustive", () => {
  it("matches every assignee kind", () => {
    const describeAssignee = (a: Assignee): string => {
      switch (a.kind) {
        case "orc":
          return `orc ${a.orcId}`;
        case "clan":
          return `clan ${a.clanId}`;
        case "human":
          return `human ${a.userId}`;
        default:
          return exhaustive(a);
      }
    };
    void describeAssignee;
    expect(true).toBe(true);
  });
});
