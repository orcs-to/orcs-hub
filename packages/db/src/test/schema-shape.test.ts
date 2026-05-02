import type {
  ApprovalPolicy,
  Assignee,
  CheckpointOutcome,
  CheckpointReason,
  ErrorReport,
  MissionRunStatus,
  MissionStatus,
  RiskLevel,
  ToolProtocol,
  ToolRiskClass,
  UsageEventKind,
} from "@orcs-to/core";
import { describe, expectTypeOf, it } from "vitest";
import type {
  approvals,
  checkpoints,
  missionRuns,
  missions,
  receipts,
  tools,
  usageEvents,
} from "../schema/index.js";

/**
 * These are pure type-level assertions: the Drizzle row type for each
 * column matches the canonical domain type from @orcs-to/core. If a
 * domain type is renamed or its variants change, the schema fails to
 * typecheck — which is the signal to update the corresponding `.$type<>()`.
 */
describe("Drizzle schema shape matches core domain types", () => {
  it("missions.status uses MissionStatus", () => {
    expectTypeOf<typeof missions.$inferSelect.status>().toEqualTypeOf<MissionStatus>();
  });

  it("missions.riskLevel uses RiskLevel", () => {
    expectTypeOf<typeof missions.$inferSelect.riskLevel>().toEqualTypeOf<RiskLevel>();
  });

  it("missions.assignee uses Assignee | null", () => {
    expectTypeOf<typeof missions.$inferSelect.assignee>().toEqualTypeOf<Assignee | null>();
  });

  it("missions.approvalPolicy uses ApprovalPolicy", () => {
    expectTypeOf<typeof missions.$inferSelect.approvalPolicy>().toEqualTypeOf<ApprovalPolicy>();
  });

  it("mission_runs.status uses MissionRunStatus", () => {
    expectTypeOf<typeof missionRuns.$inferSelect.status>().toEqualTypeOf<MissionRunStatus>();
  });

  it("mission_runs.error uses ErrorReport | null", () => {
    expectTypeOf<typeof missionRuns.$inferSelect.error>().toEqualTypeOf<ErrorReport | null>();
  });

  it("checkpoints.reason uses CheckpointReason", () => {
    expectTypeOf<typeof checkpoints.$inferSelect.reason>().toEqualTypeOf<CheckpointReason>();
  });

  it("checkpoints.outcome uses CheckpointOutcome", () => {
    expectTypeOf<typeof checkpoints.$inferSelect.outcome>().toEqualTypeOf<CheckpointOutcome>();
  });

  it("approvals.outcome excludes pending", () => {
    expectTypeOf<typeof approvals.$inferSelect.outcome>().toEqualTypeOf<
      Exclude<CheckpointOutcome, "pending">
    >();
  });

  it("tools.protocol uses ToolProtocol", () => {
    expectTypeOf<typeof tools.$inferSelect.protocol>().toEqualTypeOf<ToolProtocol>();
  });

  it("tools.riskClass uses ToolRiskClass", () => {
    expectTypeOf<typeof tools.$inferSelect.riskClass>().toEqualTypeOf<ToolRiskClass>();
  });

  it("usage_events.kind uses UsageEventKind", () => {
    expectTypeOf<typeof usageEvents.$inferSelect.kind>().toEqualTypeOf<UsageEventKind>();
  });

  it("receipts has no updatedAt (immutable)", () => {
    type Keys = keyof typeof receipts.$inferSelect;
    expectTypeOf<Keys>().not.toMatchTypeOf<"updatedAt">();
  });
});
