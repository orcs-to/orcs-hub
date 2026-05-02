import type { ToolProtocol, ToolRiskClass } from "@orcs-to/core";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organizations } from "./orgs.js";

export const tools = pgTable("tools", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  protocol: text("protocol").$type<ToolProtocol>().notNull(),
  endpoint: text("endpoint").notNull(),
  /** JSON Schema string. Validated at invocation time, not on insert. */
  schema: text("schema").notNull(),
  riskClass: text("risk_class").$type<ToolRiskClass>().notNull(),
  credentialId: text("credential_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Credentials are referenced by id; the actual secret material lives in
 * a secrets backend (env, AWS Secrets Manager, ...) keyed by `secret_ref`.
 * Never store secret bytes in this column.
 */
export const toolCredentials = pgTable("tool_credentials", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  toolId: text("tool_id")
    .notNull()
    .references(() => tools.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"bearer" | "basic" | "oauth2" | "api-key" | "none">().notNull(),
  secretRef: text("secret_ref").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
