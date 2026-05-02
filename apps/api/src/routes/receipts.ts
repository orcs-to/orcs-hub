import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { withTenant } from "@orcs-to/db";
import { receipts } from "@orcs-to/db/schema";
import { and, eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import { type ReceiptRowLike, rowToReceipt } from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import { ErrorResponseSchema, ReceiptResponseSchema, z } from "../schemas.js";

const errorBody = (error: string, reason?: string) =>
  reason !== undefined ? { error, reason } : { error };

const idParam = z.object({ id: z.string().min(1) });

/**
 * Build the `/missions/:id/receipt` route group.
 *
 * The receipt is the trust artifact for a completed mission. v0 returns
 * 404 when no receipt row exists yet — the worker writes that row in a
 * later track. When present we return it; readers don't need to care
 * which run produced it (the receipt row points back at its run).
 */
export const buildReceiptRoutes = (deps: ApiDeps): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const routeDef = createRoute({
    method: "get",
    path: "/{id}/receipt",
    tags: ["receipts"],
    summary: "Get the receipt for a succeeded mission.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Receipt for the mission.",
        content: { "application/json": { schema: ReceiptResponseSchema } },
      },
      404: {
        description: "No receipt exists for this mission yet.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(routeDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(receipts)
        .where(and(eq(receipts.missionId, id), eq(receipts.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "receipt"), 404);
    return c.json(rowToReceipt(row as unknown as ReceiptRowLike), 200);
  });

  return app;
};
