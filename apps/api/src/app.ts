import { OpenAPIHono } from "@hono/zod-openapi";
import type { AuthProvider, RunEngine } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { Scalar } from "@scalar/hono-api-reference";
import { cors } from "hono/cors";
import type { ApiDeps } from "./deps.js";
import type { ApiVariables } from "./middleware/require-session.js";
import { buildCheckpointRoutes } from "./routes/checkpoints.js";
import { buildClanRoutes } from "./routes/clans.js";
import { buildMeRoutes } from "./routes/me.js";
import { buildMissionRoutes } from "./routes/missions.js";
import { buildOrcRoutes } from "./routes/orcs.js";
import { buildReceiptsListRoutes } from "./routes/receipts-list.js";
import { buildReceiptRoutes } from "./routes/receipts.js";
import { type GithubWebhookDeps, buildGithubWebhookRoutes } from "./routes/webhooks-github.js";

/**
 * Build the Hono app. Exposed as a function so the test suite can
 * exercise routes without binding a port.
 *
 * `authProvider` resolves sessions for `requireSession`-gated routes
 * (`/me`, mission/checkpoint/receipt routes when `db`+`runEngine` wired).
 * `db` is the Drizzle client; every tenant-scoped query goes through
 * `withTenant`. `runEngine` is injected so unit tests can pass a stub
 * and `apps/api/src/index.ts` wires a `TemporalRunEngine` for prod.
 *
 * `githubWebhook` is optional — when provided, the GitHub webhook route
 * is mounted at `/webhooks/github`. When omitted, the path 404s. This
 * lets the apps/api process boot without GitHub credentials in dev.
 *
 * `webOrigin` configures the browser origin allowed by CORS. Defaults
 * to `http://localhost:3000` so the bare `pnpm dev` flow Just Works.
 * Production deploys override via the `WEB_ORIGIN` env var (read in
 * `apps/api/src/index.ts`).
 */
export type BuildAppInput = {
  readonly authProvider: AuthProvider;
  readonly db?: OrcsDb;
  readonly runEngine?: RunEngine;
  readonly githubWebhook?: GithubWebhookDeps;
  readonly webOrigin?: string;
  /**
   * Better Auth's HTTP handler. When provided, it is mounted at
   * `ALL /api/auth/*` so sign-up / sign-in / sign-out / session
   * endpoints live on this same Hono app — `summon`'s bootstrap-user
   * step POSTs to `${apiBaseUrl}/api/auth/sign-up/email` and the web
   * sign-in form POSTs to `${apiBaseUrl}/api/auth/sign-in/email`.
   *
   * Tests and the no-op dev boot can omit this; the auth routes will
   * 404, which matches the legacy behaviour.
   */
  readonly betterAuthHandler?: (request: Request) => Promise<Response>;
};

export const buildApp = (input: BuildAppInput): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();

  const allowedOrigin = input.webOrigin ?? "http://localhost:3000";
  app.use(
    "*",
    cors({
      origin: allowedOrigin,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      credentials: true,
      maxAge: 600,
    }),
  );

  app.get("/health", (c) => c.json({ status: "ok" as const }));

  if (input.betterAuthHandler) {
    // Better Auth owns sign-up / sign-in / sign-out / session etc.
    // under `/api/auth/*`. We forward the raw `Request` so Better Auth
    // sees the original headers (cookies, signature) unmodified.
    const handler = input.betterAuthHandler;
    app.all("/api/auth/*", (c) => handler(c.req.raw));
  }

  app.route("/me", buildMeRoutes(input.authProvider));

  if (input.githubWebhook) {
    app.route("/webhooks/github", buildGithubWebhookRoutes(input.githubWebhook));
  }

  if (input.db && input.runEngine) {
    const deps: ApiDeps = {
      authProvider: input.authProvider,
      db: input.db,
      runEngine: input.runEngine,
    };
    app.route("/missions", buildMissionRoutes(deps));
    app.route("/missions", buildReceiptRoutes(deps));
    app.route("/checkpoints", buildCheckpointRoutes(deps));
    app.route("/clans", buildClanRoutes(deps));
    app.route("/orcs", buildOrcRoutes(deps));
    app.route("/receipts", buildReceiptsListRoutes(deps));
  }

  app.doc("/openapi.json", {
    openapi: "3.0.0",
    info: {
      title: "orcs API",
      version: "0.0.0",
      description: "orcs control-plane HTTP API. Missions in, receipts out.",
    },
  });

  app.get(
    "/docs",
    Scalar({
      url: "/openapi.json",
      pageTitle: "orcs API Reference",
    }),
  );

  return app;
};
