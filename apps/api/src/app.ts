import type { AuthProvider } from "@orcs-to/auth";
import { Hono } from "hono";
import type { ApiVariables } from "./middleware/require-session.js";
import { buildMeRoutes } from "./routes/me.js";
import { type GithubWebhookDeps, buildGithubWebhookRoutes } from "./routes/webhooks-github.js";

/**
 * Build the Hono app. Exposed as a function so the test suite can
 * exercise routes without binding a port.
 *
 * `authProvider` is required when any session-gated route is mounted;
 * for the v0 surface only `/me` requires it.
 *
 * `githubWebhook` is optional — when provided, the GitHub webhook route
 * is mounted at `/webhooks/github`. When omitted, the path 404s. This
 * lets the apps/api process boot without GitHub credentials in dev.
 * The route owner is `team-github` (track `github-adapter_20260502`).
 */
export type BuildAppInput = {
  readonly authProvider: AuthProvider;
  readonly githubWebhook?: GithubWebhookDeps;
};

export const buildApp = (input: BuildAppInput): Hono<{ Variables: ApiVariables }> => {
  const app = new Hono<{ Variables: ApiVariables }>();

  app.get("/health", (c) => c.json({ status: "ok" as const }));
  app.route("/me", buildMeRoutes(input.authProvider));
  if (input.githubWebhook) {
    app.route("/webhooks/github", buildGithubWebhookRoutes(input.githubWebhook));
  }

  return app;
};
