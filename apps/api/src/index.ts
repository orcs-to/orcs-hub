import { serve } from "@hono/node-server";
import { NoopAuthProvider, NoopRunEngine } from "@orcs-to/core";
import { buildApp } from "./app.js";

const port = Number(process.env["PORT"] ?? 3001);

// The CLI / OSS deploy wires `BetterAuthProvider`, the production
// `OrcsDb`, and a `TemporalRunEngine` here; the bare
// `pnpm --filter @orcs-to/api dev` boot uses no-ops so the surface is
// callable without external services.
const webOrigin = process.env["WEB_ORIGIN"];
const app = buildApp({
  authProvider: new NoopAuthProvider(),
  runEngine: new NoopRunEngine(),
  ...(webOrigin !== undefined ? { webOrigin } : {}),
});

serve({ fetch: app.fetch, port }, (info) => {
  console.info(`[api] listening on :${info.port}`);
});
