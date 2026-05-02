import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type OrcsDb = ReturnType<typeof createClient>["db"];
export type OrcsSql = ReturnType<typeof createClient>["sql"];

/**
 * Build a Drizzle client + raw `postgres-js` handle. The raw handle is
 * needed for `withTenant` (which calls `SET LOCAL`) and for migration
 * tooling that runs raw SQL files (RLS policies).
 *
 * Callers should reuse the same instance for the lifetime of the
 * process; postgres-js manages connection pooling internally.
 */
export const createClient = (input: {
  readonly url: string;
  readonly max?: number;
}): {
  readonly db: ReturnType<typeof drizzle<typeof schema>>;
  readonly sql: ReturnType<typeof postgres>;
} => {
  const sql = postgres(input.url, {
    max: input.max ?? 10,
    onnotice: () => {
      /* swallow NOTICE; rely on logs */
    },
  });
  const db = drizzle(sql, { schema });
  return { db, sql };
};
