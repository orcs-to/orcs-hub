import { serve } from "@hono/node-server";
import { BetterAuthProvider, createBetterAuth } from "@orcs-to/auth";
import type { AuthProvider } from "@orcs-to/auth";
import { NoopAuthProvider, NoopRunEngine } from "@orcs-to/core";
import { createClient } from "@orcs-to/db";
import { buildApp } from "./app.js";

/**
 * `apps/api` boot sequence. orcs is going public, so the default flow
 * favours production users:
 *
 *   - When `ORCS_DATABASE_URL` and (`ORCS_AUTH_SECRET` |
 *     `BETTER_AUTH_SECRET`) are present we wire `BetterAuthProvider`,
 *     mount Better Auth's HTTP handler at `/api/auth/*`, and the api
 *     can issue real sessions.
 *   - When either is missing OR `ORCS_AUTH=noop` is set explicitly we
 *     log a clear warning and fall back to `NoopAuthProvider` so a
 *     developer kicking the tyres without a DB still gets `/health`,
 *     `/openapi.json`, and `/docs`.
 *
 * Env contract:
 *
 *   PORT                   listen port; defaults to 3001.
 *   ORCS_DATABASE_URL      postgres connection string. Required for auth.
 *   ORCS_AUTH_SECRET       HMAC signing key for cookies. Required for
 *                          auth. `BETTER_AUTH_SECRET` accepted as alias.
 *   ORCS_API_BASE_URL      public origin for Better Auth's `baseURL`
 *                          (used for absolute callback URLs and CSRF).
 *                          Defaults to `http://localhost:${PORT}`.
 *   ORCS_AUTH=noop         opt out of BetterAuthProvider regardless of
 *                          the other vars.
 *   WEB_ORIGIN             browser origin allowed by CORS; defaults to
 *                          `http://localhost:3000`.
 */

const port = Number(process.env["PORT"] ?? 3001);

const databaseUrl = process.env["ORCS_DATABASE_URL"];
const authSecret = process.env["ORCS_AUTH_SECRET"] ?? process.env["BETTER_AUTH_SECRET"];
const authMode = process.env["ORCS_AUTH"];
const webOrigin = process.env["WEB_ORIGIN"];
const apiBaseUrl = process.env["ORCS_API_BASE_URL"] ?? `http://localhost:${port}`;

let authProvider: AuthProvider;
let betterAuthHandler: ((request: Request) => Promise<Response>) | undefined;

if (authMode === "noop") {
  console.warn("[api] ORCS_AUTH=noop — using NoopAuthProvider. Sessions will not be issued.");
  authProvider = new NoopAuthProvider();
} else if (databaseUrl && authSecret) {
  const { db } = createClient({ url: databaseUrl });
  const auth = createBetterAuth({ db, secret: authSecret, baseUrl: apiBaseUrl });
  authProvider = new BetterAuthProvider({ auth, db });
  betterAuthHandler = (request: Request) => auth.handler(request);
  console.info(
    `[api] auth wired: BetterAuthProvider against ${redactUrl(databaseUrl)} (baseUrl=${apiBaseUrl})`,
  );
} else {
  const missing: string[] = [];
  if (!databaseUrl) missing.push("ORCS_DATABASE_URL");
  if (!authSecret) missing.push("ORCS_AUTH_SECRET (or BETTER_AUTH_SECRET)");
  console.warn(
    `[api] missing ${missing.join(" + ")}; falling back to NoopAuthProvider. ` +
      `Set ORCS_AUTH=noop to silence this warning.`,
  );
  authProvider = new NoopAuthProvider();
}

const app = buildApp({
  authProvider,
  runEngine: new NoopRunEngine(),
  ...(webOrigin !== undefined ? { webOrigin } : {}),
  ...(betterAuthHandler !== undefined ? { betterAuthHandler } : {}),
});

serve({ fetch: app.fetch, port }, (info) => {
  console.info(`[api] listening on :${info.port}`);
});

/**
 * Strip credentials from a postgres URL before logging. Cheap, not
 * crypto-grade — meant only to keep `ops/log-aggregator` from showing
 * `postgres://user:password@host:5432/db` in plaintext.
 */
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = "***";
    }
    if (parsed.username) {
      parsed.username = "***";
    }
    return parsed.toString();
  } catch {
    return "<redacted>";
  }
}
