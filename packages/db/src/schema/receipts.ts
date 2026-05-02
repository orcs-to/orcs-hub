import type { CostBreakdown, ReceiptAction } from "@orcs-to/core";
import { bigint, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missionRuns } from "./mission-runs.js";
import { missions } from "./missions.js";
import { organizations } from "./orgs.js";

/**
 * The trust artifact for a completed mission. Receipts are immutable
 * once written — there is no `updated_at`. To correct a receipt, write a
 * new mission run and produce a new receipt.
 *
 * Cost breakdown is denormalized into individual columns for fast
 * filtering ("show me all missions over $10") plus the canonical JSONB
 * blob for full-fidelity replay.
 */
export const receipts = pgTable("receipts", {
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
  plan: jsonb("plan").$type<readonly string[]>().notNull(),
  actions: jsonb("actions").$type<readonly ReceiptAction[]>().notNull(),
  artifactIds: jsonb("artifact_ids").$type<readonly string[]>().notNull(),
  approvalIds: jsonb("approval_ids").$type<readonly string[]>().notNull(),
  costs: jsonb("costs").$type<CostBreakdown>().notNull(),
  modelTokensInput: integer("model_tokens_input").notNull(),
  modelTokensOutput: integer("model_tokens_output").notNull(),
  sandboxSeconds: integer("sandbox_seconds").notNull(),
  toolCalls: integer("tool_calls").notNull(),
  storageBytes: bigint("storage_bytes", { mode: "number" }).notNull(),
  totalUsd: integer("total_usd_micros").notNull(),
  risks: jsonb("risks").$type<readonly string[]>().notNull(),
  finalAnswer: text("final_answer").notNull(),
  /** UserId or the literal "system". */
  authoredBy: text("authored_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
