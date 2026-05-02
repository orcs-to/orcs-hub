import type { AuthProvider } from "@orcs-to/auth";
import { Hono } from "hono";
import type { ApiVariables } from "./middleware/require-session.js";
import { buildMeRoutes } from "./routes/me.js";

/**
 * Build the Hono app. Exposed as a function so the test suite can
 * exercise routes without binding a port.
 *
 * `authProvider` is required when any session-gated route is mounted;
 * for the v0 surface only `/me` requires it.
 */
export type BuildAppInput = {
  readonly authProvider: AuthProvider;
};

export const buildApp = (input: BuildAppInput): Hono<{ Variables: ApiVariables }> => {
  const app = new Hono<{ Variables: ApiVariables }>();

  app.get("/health", (c) => c.json({ status: "ok" as const }));
  app.route("/me", buildMeRoutes(input.authProvider));

  return app;
};
