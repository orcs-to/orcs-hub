import type { AuthProvider } from "@orcs-to/auth";
import { Hono } from "hono";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";

/**
 * `/me` returns the resolved session for the current request. Used as
 * the canonical example of a `requireSession`-gated route; downstream
 * tracks add real read endpoints on top of the same middleware.
 */
export const buildMeRoutes = (provider: AuthProvider): Hono<{ Variables: ApiVariables }> => {
  const app = new Hono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(provider));
  app.get("/", (c) => {
    const session = c.get("session");
    return c.json({
      userId: session.userId,
      orgId: session.orgId,
      expiresAt: session.expiresAt.toISOString(),
    });
  });
  return app;
};
