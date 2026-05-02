import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./orgs.js";

/**
 * Better Auth-owned tables.
 *
 * Better Auth ships four canonical tables: `user`, `session`, `account`,
 * `verification`. We map them onto our plural-named convention by
 * passing `usePlural: true` to the Drizzle adapter, so the model `user`
 * resolves to our existing `users` table (declared in `orgs.ts`),
 * `session` → `sessions`, `account` → `accounts`, `verification` →
 * `verifications`.
 *
 * RLS posture (deliberate):
 *   - Auth tables are **not** under FORCE ROW LEVEL SECURITY.
 *   - They are global identity tables. A session is a user-scoped
 *     artifact, not an org-scoped one; the active org lives as a column
 *     on `sessions.active_org_id`. Memberships (in `orgs.ts`) remain the
 *     source of truth for which orgs a user can act in.
 *   - Better Auth's adapter does not run inside `withTenant`, so adding
 *     RLS here would break authentication entirely.
 *   - After a session is resolved, the API switches into `withTenant`
 *     for any org-scoped read; tenancy is enforced from that point
 *     forward. Auth tables themselves never carry per-org rows.
 *
 * The column names match Better Auth's expected `fieldName` values when
 * the Drizzle adapter is configured with default `usePlural: true` and
 * no field-name overrides. Camel-case TS keys map to snake-case DB
 * columns explicitly via the second arg to `pgTable`'s column helpers.
 */

/**
 * Sessions are issued by Better Auth and validated on every request.
 * `activeOrgId` carries the current tenancy context for the session;
 * it is set/changed via Better Auth's `session.additionalFields` plumbing
 * (see `packages/auth/src/better-auth.ts`).
 */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  activeOrgId: text("activeOrgId"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Accounts hold per-provider credentials (email/password rows store the
 * hashed password; OAuth provider rows store the access/refresh tokens).
 * Better Auth manages this table internally; orcs code never reads it
 * directly.
 */
export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Verification tokens (email verification, password reset, magic link).
 * Owned by Better Auth.
 */
export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});
