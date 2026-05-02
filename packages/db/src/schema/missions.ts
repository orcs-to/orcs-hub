import type { ApprovalPolicy, Assignee, Budget, MissionStatus, RiskLevel } from "@orcs-to/core";
import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organizations, users } from "./orgs.js";

/**
 * The atomic unit of human delegation. Status transitions are driven by
 * the run engine; the row here is the durable contract between human
 * intent and machine execution.
 *
 * `definitionOfDone` and `constraints` are stored as text[] in JSONB
 * (Drizzle uses jsonb for portability across array shapes).
 *
 * `assignee` and `approvalPolicy` are discriminated unions persisted as
 * JSONB; the loader in `queries/` is responsible for re-validating them
 * before returning typed values to the rest of the system.
 */
export const missions = pgTable("missions", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  objective: text("objective").notNull(),
  context: text("context").notNull(),
  constraints: jsonb("constraints").$type<readonly string[]>().notNull(),
  definitionOfDone: jsonb("definition_of_done").$type<readonly string[]>().notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  assignee: jsonb("assignee").$type<Assignee | null>(),
  riskLevel: text("risk_level").$type<RiskLevel>().notNull(),
  budgetMaxSpendUsd: integer("budget_max_spend_usd").notNull(),
  budgetMaxSandboxSeconds: integer("budget_max_sandbox_seconds").notNull(),
  budgetMaxToolCalls: integer("budget_max_tool_calls").notNull(),
  budgetMaxWallClockSeconds: integer("budget_max_wall_clock_seconds").notNull(),
  deadline: timestamp("deadline", { withTimezone: true }),
  approvalPolicy: jsonb("approval_policy").$type<ApprovalPolicy>().notNull(),
  status: text("status").$type<MissionStatus>().notNull().default("draft"),
  createdBy: text("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type MissionRow = typeof missions.$inferSelect;
export type MissionInsert = typeof missions.$inferInsert;

// Compile-time alignment check between Drizzle row and Mission type.
// (Drizzle row has flat budget; the loader assembles the Budget object
// before returning.)
const _budgetShapeCheck: Budget = {
  maxSpendUsd: 0,
  maxSandboxSeconds: 0,
  maxToolCalls: 0,
  maxWallClockSeconds: 0,
};
void _budgetShapeCheck;
