import type { NetworkPolicy, SandboxRuntimeKind, SandboxState } from "@orcs-to/core";
import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { missions } from "./missions.js";
import { organizations } from "./orgs.js";

export const sandboxes = pgTable("sandboxes", {
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  missionId: text("mission_id").references(() => missions.id, { onDelete: "set null" }),
  runtime: text("runtime").$type<SandboxRuntimeKind>().notNull(),
  image: text("image").notNull(),
  env: jsonb("env").$type<Record<string, string>>().notNull(),
  networkPolicy: jsonb("network_policy").$type<NetworkPolicy>().notNull(),
  ttlSeconds: integer("ttl_seconds").notNull(),
  state: text("state").$type<SandboxState>().notNull(),
  destroyedAt: timestamp("destroyed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
