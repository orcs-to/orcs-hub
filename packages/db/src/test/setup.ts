import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { type OrcsDb, type OrcsSql, createClient } from "../client.js";

const here = dirname(fileURLToPath(import.meta.url));

export type TestDb = {
  readonly db: OrcsDb;
  readonly sql: OrcsSql;
  readonly container: StartedPostgreSqlContainer;
  readonly url: string;
  stop: () => Promise<void>;
};

/**
 * Boot an ephemeral Postgres via testcontainers, apply the Drizzle
 * migrations, then apply the RLS policy SQL file. Returns a ready-to-use
 * client plus a `stop` function.
 *
 * Tests that need RLS verification call this in `beforeAll` and tear
 * down in `afterAll`.
 */
export const startTestDb = async (): Promise<TestDb> => {
  const container = await new PostgreSqlContainer("postgres:17-alpine")
    .withUsername("orcs")
    .withPassword("orcs")
    .withDatabase("orcs")
    .start();

  const url = container.getConnectionUri();
  const { db, sql } = createClient({ url, max: 4 });

  await migrate(db, { migrationsFolder: resolve(here, "..", "..", "drizzle") });

  const policySql = await readFile(resolve(here, "..", "policies", "rls.sql"), "utf8");
  await sql.unsafe(policySql);

  // Sanity: verify FORCE RLS landed on a representative table.
  const status = await sql<{ forcerowsecurity: boolean; policy_count: number }[]>`
    SELECT c.relforcerowsecurity AS forcerowsecurity,
           (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policy_count
      FROM pg_class c
     WHERE c.relname = 'missions'`;
  if (!status[0]?.forcerowsecurity || status[0]?.policy_count !== 1) {
    throw new Error(
      `RLS setup failed for missions: forcerowsecurity=${status[0]?.forcerowsecurity} policies=${status[0]?.policy_count}`,
    );
  }

  // Create a non-superuser app role and grant minimal table privileges.
  // The default `orcs` role from testcontainers is SUPERUSER and would
  // bypass RLS — including FORCE RLS — so we run all application
  // queries through this `orcs_app` role instead. This mirrors the
  // production posture: migrations run as a privileged user; the app
  // connection has no BYPASSRLS attribute.
  await sql.unsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orcs_app') THEN
        CREATE ROLE orcs_app LOGIN PASSWORD 'orcs_app' NOSUPERUSER NOBYPASSRLS;
      END IF;
    END
    $$;
    GRANT USAGE ON SCHEMA public TO orcs_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO orcs_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orcs_app;
  `);

  // Close the privileged connection and reopen as the app role.
  await sql.end();
  const appUrl = url.replace(/(:\/\/)[^:]+:[^@]+(@)/, "$1orcs_app:orcs_app$2");
  const app = createClient({ url: appUrl, max: 4 });

  const stop = async () => {
    await app.sql.end();
    await container.stop();
  };

  return { db: app.db, sql: app.sql, container, url: appUrl, stop };
};
