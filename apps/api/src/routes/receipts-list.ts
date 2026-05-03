import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { withTenant } from "@orcs-to/db";
import { receipts } from "@orcs-to/db/schema";
import { type SQL, and, count, desc, eq, gte } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import { type ReceiptRowLike, rowToReceipt } from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import { ListReceiptsQuerySchema, ListReceiptsResponseSchema } from "../schemas.js";

/**
 * Build the org-wide `/receipts` list route. Paginated by `limit` /
 * `offset`; optional `since` filter narrows to receipts created at or
 * after the given ISO timestamp. Cross-tenant access is impossible —
 * `withTenant` scopes every read to the active org.
 */
export const buildReceiptsListRoutes = (
  deps: ApiDeps,
): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const listDef = createRoute({
    method: "get",
    path: "/",
    tags: ["receipts"],
    summary: "List receipts in the active org (paginated, newest first).",
    request: { query: ListReceiptsQuerySchema },
    responses: {
      200: {
        description: "Paginated list of receipts.",
        content: { "application/json": { schema: ListReceiptsResponseSchema } },
      },
    },
  });

  app.openapi(listDef, async (c) => {
    const session = c.get("session");
    const query = c.req.valid("query");

    const conditions: SQL[] = [eq(receipts.orgId, session.orgId)];
    if (query.since) {
      conditions.push(gte(receipts.createdAt, new Date(query.since)));
    }
    const where = conditions.length === 1 ? conditions[0] : and(...conditions);

    const { items, total } = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(receipts)
        .where(where)
        .orderBy(desc(receipts.createdAt))
        .limit(query.limit)
        .offset(query.offset);
      const totalRow = await tx.select({ value: count() }).from(receipts).where(where);
      return { items: rows, total: Number(totalRow[0]?.value ?? 0) };
    });

    return c.json(
      {
        items: items.map((r) => rowToReceipt(r as unknown as ReceiptRowLike)),
        total,
        limit: query.limit,
        offset: query.offset,
      },
      200,
    );
  });

  return app;
};
