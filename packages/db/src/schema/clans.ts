import type { ChainOfCommand, EscalationPolicy } from "@orcs-to/core";
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organizations } from "./orgs.js";

export const clans = pgTable("clans", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  purpose: text("purpose").notNull(),
  /** Member orcIds. Stored as JSONB array; a join table would be
   * cleaner but adds query complexity v0 doesn't need. */
  members: jsonb("members").$type<readonly string[]>().notNull(),
  chainOfCommand: jsonb("chain_of_command").$type<ChainOfCommand>().notNull(),
  escalationPolicy: jsonb("escalation_policy").$type<EscalationPolicy>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
