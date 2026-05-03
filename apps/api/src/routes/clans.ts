import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { withTenant } from "@orcs-to/db";
import { clans } from "@orcs-to/db/schema";
import { and, asc, eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import { type ClanRowLike, rowToClan } from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import { ClanResponseSchema, ErrorResponseSchema, ListClansResponseSchema, z } from "../schemas.js";

const errorBody = (error: string, reason?: string) =>
  reason !== undefined ? { error, reason } : { error };

const idParam = z.object({ id: z.string().min(1) });

/**
 * Build the `/clans` route group. Read-only in v0; clans are managed
 * through worker flows. Every read runs inside `withTenant(...)` so
 * cross-org access surfaces as 404.
 */
export const buildClanRoutes = (deps: ApiDeps): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const listDef = createRoute({
    method: "get",
    path: "/",
    tags: ["clans"],
    summary: "List clans in the active org.",
    responses: {
      200: {
        description: "Clans for the active org (alphabetical by name).",
        content: { "application/json": { schema: ListClansResponseSchema } },
      },
    },
  });

  app.openapi(listDef, async (c) => {
    const session = c.get("session");
    const rows = await withTenant(deps.db, session.orgId, async (tx) =>
      tx.select().from(clans).where(eq(clans.orgId, session.orgId)).orderBy(asc(clans.name)),
    );
    return c.json({ items: rows.map((r) => rowToClan(r as unknown as ClanRowLike)) }, 200);
  });

  const getDef = createRoute({
    method: "get",
    path: "/{id}",
    tags: ["clans"],
    summary: "Get a single clan with member orc ids resolved.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Clan found.",
        content: { "application/json": { schema: ClanResponseSchema } },
      },
      404: {
        description: "Clan not found in this org.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(getDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(clans)
        .where(and(eq(clans.id, id), eq(clans.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "clan"), 404);
    return c.json(rowToClan(row as unknown as ClanRowLike), 200);
  });

  return app;
};
