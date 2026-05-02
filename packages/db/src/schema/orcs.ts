import type { OrcCostModel, OrcRuntime } from "@orcs-to/core";
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { clans } from "./clans.js";
import { organizations } from "./orgs.js";

/**
 * Registered worker. Table name `orcs` matches the public vocabulary
 * primitive — no synonym ("agent") is used in the DB layer.
 */
export const orcs = pgTable("orcs", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  role: text("role").notNull(),
  runtime: text("runtime").$type<OrcRuntime>().notNull(),
  clanId: text("clan_id").references(() => clans.id, { onDelete: "set null" }),
  capabilities: jsonb("capabilities").$type<readonly string[]>().notNull(),
  toolIds: jsonb("tool_ids").$type<readonly string[]>().notNull(),
  skillIds: jsonb("skill_ids").$type<readonly string[]>().notNull(),
  permissions: jsonb("permissions").$type<readonly string[]>().notNull(),
  memoryScope: text("memory_scope").$type<"ephemeral" | "mission" | "clan" | "org">().notNull(),
  costModel: jsonb("cost_model").$type<OrcCostModel>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
