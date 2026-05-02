import { Hono } from "hono";

/**
 * Build the Hono app. Exposed as a function so the test suite can
 * exercise routes without binding a port.
 *
 * Routes: only `/health` for v0. Mission/receipt/checkpoint endpoints
 * land in subsequent tracks once the run engine is wired.
 */
export const buildApp = (): Hono => {
  const app = new Hono();

  app.get("/health", (c) => c.json({ status: "ok" as const }));

  return app;
};
