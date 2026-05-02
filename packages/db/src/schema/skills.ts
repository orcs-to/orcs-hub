import type { SkillExample } from "@orcs-to/core";
import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organizations } from "./orgs.js";

export const skills = pgTable("skills", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  instructions: text("instructions").notNull(),
  requiredToolIds: jsonb("required_tool_ids").$type<readonly string[]>().notNull(),
  requiredPermissions: jsonb("required_permissions").$type<readonly string[]>().notNull(),
  examples: jsonb("examples").$type<readonly SkillExample[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
