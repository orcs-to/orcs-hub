import type { OrcsDb } from "@orcs-to/db";
import * as schema from "@orcs-to/db/schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

/**
 * Build a Better Auth instance wired to the orcs Drizzle schema.
 *
 * `usePlural: true` makes Better Auth's singular model names (`user`,
 * `session`, `account`, `verification`) resolve to our plural-named
 * tables (`users`, `sessions`, `accounts`, `verifications`).
 *
 * Sessions carry an `activeOrgId` field via Better Auth's
 * `session.additionalFields` plumbing. The column is declared on the
 * `sessions` Drizzle schema; Better Auth reads/writes it transparently.
 *
 * The factory accepts a `secret` (HMAC signing key for cookies) and a
 * `baseUrl` (used in absolute callback URLs and CSRF checks). Both are
 * required in production; tests may pass deterministic dummies.
 */
export type CreateBetterAuthInput = {
  readonly db: OrcsDb;
  readonly secret: string;
  readonly baseUrl: string;
};

export const createBetterAuth = (input: CreateBetterAuthInput): ReturnType<typeof betterAuth> => {
  return betterAuth({
    database: drizzleAdapter(input.db, {
      provider: "pg",
      schema,
      usePlural: true,
    }),
    secret: input.secret,
    baseURL: input.baseUrl,
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      // Verification flow lives on Better Auth's surface; orcs does not
      // gate sign-in on it for v0. A follow-up track wires email-sender
      // adapters and flips this to true.
      requireEmailVerification: false,
    },
    session: {
      additionalFields: {
        activeOrgId: {
          type: "string",
          required: false,
        },
      },
    },
  });
};

export type BetterAuth = ReturnType<typeof createBetterAuth>;
