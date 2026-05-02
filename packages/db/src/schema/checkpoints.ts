import type { CheckpointOutcome, CheckpointReason, Evidence } from "@orcs-to/core";
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missionRuns } from "./mission-runs.js";
import { organizations, users } from "./orgs.js";

export const checkpoints = pgTable("checkpoints", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  missionRunId: text("mission_run_id")
    .notNull()
    .references(() => missionRuns.id, { onDelete: "cascade" }),
  reason: text("reason").$type<CheckpointReason>().notNull(),
  summary: text("summary").notNull(),
  evidence: jsonb("evidence").$type<readonly Evidence[]>().notNull(),
  /**
   * Either a UserId (text) or the literal "any-org-member". Stored as
   * plain text; loader narrows to the union type.
   */
  requiredReviewer: text("required_reviewer").notNull(),
  outcome: text("outcome").$type<CheckpointOutcome>().notNull().default("pending"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const approvals = pgTable("approvals", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  checkpointId: text("checkpoint_id")
    .notNull()
    .references(() => checkpoints.id, { onDelete: "cascade" }),
  approverId: text("approver_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  outcome: text("outcome").$type<Exclude<CheckpointOutcome, "pending">>().notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
