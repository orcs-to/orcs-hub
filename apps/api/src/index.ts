import { serve } from "@hono/node-server";
import { NoopAuthProvider } from "@orcs-to/core";
import { buildApp } from "./app.js";

const port = Number(process.env["PORT"] ?? 3001);

// The CLI / OSS deploy wires a real `BetterAuthProvider` here; for bare
// `pnpm --filter @orcs-to/api dev` we fall back to `NoopAuthProvider`,
// which rejects every session and surfaces the path explicitly.
const app = buildApp({ authProvider: new NoopAuthProvider() });
serve({ fetch: app.fetch, port }, (info) => {
  console.info(`[api] listening on :${info.port}`);
});
