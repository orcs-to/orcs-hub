/**
 * Apply Drizzle migrations + RLS policies to the configured database.
 * Run via `pnpm --filter @orcs-to/db db:migrate`.
 *
 * Migrations are idempotent (Drizzle tracks applied migrations in
 * `drizzle.__drizzle_migrations`). The RLS policy file is replayable as
 * long as `CREATE POLICY` clauses are not duplicated; for safety the
 * file uses `DROP POLICY IF EXISTS` ... wait, no it doesn't — for v0
 * the policy file is applied once during initial migration. Subsequent
 * policy changes ship as new SQL files in `drizzle/extra/`.
 */
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createClient } from "./client.js";

const here = dirname(fileURLToPath(import.meta.url));

const main = async (): Promise<void> => {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    throw new Error("DATABASE_URL is required");
  }

  const { db, sql } = createClient({ url, max: 1 });

  await migrate(db, { migrationsFolder: resolve(here, "..", "drizzle") });

  const policySql = await readFile(resolve(here, "policies", "rls.sql"), "utf8");
  // Skip if already applied (presence of one of the policies signals the file has run).
  const policyAlreadyApplied = await sql<
    { exists: boolean }[]
  >`SELECT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'tenant_isolation' AND tablename = 'missions') AS exists`;
  if (policyAlreadyApplied[0]?.exists) {
    console.info("[migrate] RLS policies already applied; skipping");
  } else {
    await sql.unsafe(policySql);
    console.info("[migrate] applied RLS policies");
  }

  await sql.end();
};

main().catch((err) => {
  console.error("[migrate] failed", err);
  process.exit(1);
});
