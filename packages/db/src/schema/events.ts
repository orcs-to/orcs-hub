import type { UsageEventKind } from "@orcs-to/core";
import { bigint, doublePrecision, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missionRuns } from "./mission-runs.js";
import { missions } from "./missions.js";
import { organizations } from "./orgs.js";

/**
 * Append-only audit log. Every state change of consequence (mission
 * created, checkpoint resolved, sandbox destroyed, tool credential
 * rotated) writes a row here. Never updated.
 */
export const auditEvents = pgTable("audit_events", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  /** Subject of the action: a user id, an orc id, or "system". */
  actorRef: text("actor_ref").notNull(),
  /** Stable machine action name, e.g. "mission.created", "checkpoint.approved". */
  action: text("action").notNull(),
  /** Free-form JSON payload — exact shape is per-action and validated at write site. */
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  resource: text("resource").notNull(),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Append-only usage ledger. The billing provider summarizes these rows
 * into Stripe usage records (in cloud) or into receipts (everywhere).
 */
export const usageEvents = pgTable("usage_events", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  missionId: text("mission_id")
    .notNull()
    .references(() => missions.id, { onDelete: "cascade" }),
  missionRunId: text("mission_run_id")
    .notNull()
    .references(() => missionRuns.id, { onDelete: "cascade" }),
  kind: text("kind").$type<UsageEventKind>().notNull(),
  units: bigint("units", { mode: "number" }).notNull(),
  costUsd: doublePrecision("cost_usd").notNull(),
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
});
