import type { OrgId } from "@orcs-to/core";
import { sql as sqlTag } from "drizzle-orm";
import type { OrcsDb } from "../client.js";

/**
 * Run a callback inside a transaction with `orcs.org_id` set to the
 * given org. The Postgres RLS policies key off this session variable,
 * so any query inside this scope sees only that tenant's rows.
 *
 * `SET LOCAL` is scoped to the current transaction — it does not leak
 * to subsequent queries on the same connection.
 *
 * Bypassing this helper is a privilege escalation. The lint rule in
 * `code_styleguides/typescript.md` flags any `db.<table>.select()` that
 * is not inside a `withTenant` callback (enforcement landing in a later
 * track; today this is reviewer discipline).
 */
export const withTenant = async <T>(
  db: OrcsDb,
  orgId: OrgId,
  callback: (tx: Parameters<Parameters<OrcsDb["transaction"]>[0]>[0]) => Promise<T>,
): Promise<T> => {
  return db.transaction(async (tx) => {
    // postgres-js requires set_config for safe-binding the value; raw
    // string interpolation is risky if `orgId` is ever user-controlled.
    await tx.execute(sqlTag`SELECT set_config('orcs.org_id', ${orgId}, true)`);
    return callback(tx);
  });
};
