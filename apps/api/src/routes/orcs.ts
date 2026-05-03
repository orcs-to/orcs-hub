import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { withTenant } from "@orcs-to/db";
import { orcs } from "@orcs-to/db/schema";
import { and, asc, eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import { type OrcRowLike, rowToOrc } from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import { ErrorResponseSchema, ListOrcsResponseSchema, OrcResponseSchema, z } from "../schemas.js";

const errorBody = (error: string, reason?: string) =>
  reason !== undefined ? { error, reason } : { error };

const idParam = z.object({ id: z.string().min(1) });

/**
 * Build the `/orcs` route group. Read-only in v0; the registry of
 * workers is populated by separate provisioning flows. Every read runs
 * inside `withTenant(...)` so cross-org access returns 404.
 */
export const buildOrcRoutes = (deps: ApiDeps): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const listDef = createRoute({
    method: "get",
    path: "/",
    tags: ["orcs"],
    summary: "List orcs in the active org.",
    responses: {
      200: {
        description: "Orcs for the active org (alphabetical by name).",
        content: { "application/json": { schema: ListOrcsResponseSchema } },
      },
    },
  });

  app.openapi(listDef, async (c) => {
    const session = c.get("session");
    const rows = await withTenant(deps.db, session.orgId, async (tx) =>
      tx.select().from(orcs).where(eq(orcs.orgId, session.orgId)).orderBy(asc(orcs.name)),
    );
    return c.json({ items: rows.map((r) => rowToOrc(r as unknown as OrcRowLike)) }, 200);
  });

  const getDef = createRoute({
    method: "get",
    path: "/{id}",
    tags: ["orcs"],
    summary: "Get a single orc.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Orc found.",
        content: { "application/json": { schema: OrcResponseSchema } },
      },
      404: {
        description: "Orc not found in this org.",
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
        .from(orcs)
        .where(and(eq(orcs.id, id), eq(orcs.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "orc"), 404);
    return c.json(rowToOrc(row as unknown as OrcRowLike), 200);
  });

  return app;
};
