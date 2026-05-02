import type { ErrorReport, MissionRunStatus } from "@orcs-to/core";
import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missions } from "./missions.js";
import { organizations } from "./orgs.js";

/**
 * One execution attempt of a mission. The run engine writes here at every
 * lifecycle transition. The status discriminator gates which other
 * fields are populated:
 *
 * - `running`/`checkpointed` → `sandbox_id` set
 * - `checkpointed` → `checkpoint_id` set
 * - `succeeded` → `receipt_id` and `ended_at` set
 * - `failed` → `error` JSONB and `ended_at` set
 * - `cancelled` → `cancel_reason` and `ended_at` set
 *
 * Application-level invariants are enforced by the loader in queries/;
 * the schema is permissive to keep migrations simple.
 */
export const missionRuns = pgTable("mission_runs", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id, { onDelete: "cascade" }),
  attempt: integer("attempt").notNull(),
  status: text("status").$type<MissionRunStatus>().notNull(),
  sandboxId: text("sandbox_id"),
  checkpointId: text("checkpoint_id"),
  receiptId: text("receipt_id"),
  error: jsonb("error").$type<ErrorReport | null>(),
  cancelReason: text("cancel_reason"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type MissionRunRow = typeof missionRuns.$inferSelect;
export type MissionRunInsert = typeof missionRuns.$inferInsert;
