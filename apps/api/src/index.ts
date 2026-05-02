import { serve } from "@hono/node-server";
import { buildApp } from "./app.js";

const port = Number(process.env["PORT"] ?? 3001);

const app = buildApp();
serve({ fetch: app.fetch, port }, (info) => {
  console.info(`[api] listening on :${info.port}`);
});
