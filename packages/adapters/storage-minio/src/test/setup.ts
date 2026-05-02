import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { orgId as makeOrgId } from "@orcs-to/core";
import { type OrcsDb, type OrcsSql, createClient, withTenant } from "@orcs-to/db";
import { memberships, missionRuns, missions, organizations, users } from "@orcs-to/db/schema";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { GenericContainer, Wait } from "testcontainers";

export type StorageTestEnv = {
  readonly db: OrcsDb;
  readonly sql: OrcsSql;
  readonly s3: S3Client;
  readonly endpoint: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
  stop: () => Promise<void>;
};

const MINIO_USER = "orcs-test";
const MINIO_PASSWORD = "orcs-test-secret";

const dbMigrationsFolder = (): string => {
  const req = createRequire(import.meta.url);
  const dbPkgPath = req.resolve("@orcs-to/db/package.json");
  return resolve(dirname(dbPkgPath), "drizzle");
};

const dbPoliciesFile = (): string => {
  const req = createRequire(import.meta.url);
  const dbPkgPath = req.resolve("@orcs-to/db/package.json");
  return resolve(dirname(dbPkgPath), "src", "policies", "rls.sql");
};

/**
 * Boot a Postgres + MinIO pair via testcontainers, run the Drizzle
 * migrations, install RLS, seed two orgs (`org_a`, `org_b`) plus one
 * `run_test` mission_run row in each, then return a ready-to-use
 * `OrcsDb` (running as the non-superuser `orcs_app` role so RLS is
 * enforced) plus an `S3Client` pointed at the MinIO endpoint.
 *
 * The contract suite uses fixed IDs `org_a`, `org_b`, and
 * `run_test`; this seed makes those FKs satisfiable for `put`.
 */
export const startStorageTestEnv = async (): Promise<StorageTestEnv> => {
  const pg = await new PostgreSqlContainer("postgres:17-alpine")
    .withUsername("orcs")
    .withPassword("orcs")
    .withDatabase("orcs")
    .start();

  const minio = await new GenericContainer("minio/minio:RELEASE.2024-12-18T13-15-44Z")
    .withCommand(["server", "/data", "--console-address", ":9001"])
    .withEnvironment({
      MINIO_ROOT_USER: MINIO_USER,
      MINIO_ROOT_PASSWORD: MINIO_PASSWORD,
    })
    .withExposedPorts(9000, 9001)
    .withWaitStrategy(Wait.forHttp("/minio/health/ready", 9000).withStartupTimeout(60_000))
    .start();

  const setup = await setupSchemaAndSeed(pg);
  const endpoint = `http://${minio.getHost()}:${minio.getMappedPort(9000)}`;

  const s3 = new S3Client({
    region: "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: MINIO_USER, secretAccessKey: MINIO_PASSWORD },
  });

  const stop = async (): Promise<void> => {
    s3.destroy();
    await setup.app.sql.end();
    await pg.stop();
    await minio.stop();
  };

  return {
    db: setup.app.db,
    sql: setup.app.sql,
    s3,
    endpoint,
    accessKeyId: MINIO_USER,
    secretAccessKey: MINIO_PASSWORD,
    bucket: "orcs-artifacts-test",
    stop,
  };
};

type AppHandles = {
  readonly db: OrcsDb;
  readonly sql: OrcsSql;
};

const setupSchemaAndSeed = async (pg: StartedPostgreSqlContainer): Promise<{ app: AppHandles }> => {
  const url = pg.getConnectionUri();
  const adminClient = createClient({ url, max: 4 });

  await migrate(adminClient.db, { migrationsFolder: dbMigrationsFolder() });
  const policySql = await readFile(dbPoliciesFile(), "utf8");
  await adminClient.sql.unsafe(policySql);

  // Seed orgs + a user + memberships + missions + mission_runs as the
  // privileged superuser so we don't have to dance around RLS for
  // fixtures. Application paths still go through `orcs_app` later.
  await adminClient.db.insert(organizations).values([
    { id: "org_a", name: "Org A", slug: "a-storage" },
    { id: "org_b", name: "Org B", slug: "b-storage" },
  ]);
  await adminClient.db.insert(users).values({
    id: "usr_storage",
    email: "storage@example.test",
    name: "Storage Tester",
  });
  await adminClient.db.insert(memberships).values([
    { orgId: "org_a", userId: "usr_storage", role: "owner" },
    { orgId: "org_b", userId: "usr_storage", role: "owner" },
  ]);

  // Bootstrap the orcs_app role (non-superuser, no BYPASSRLS).
  await adminClient.sql.unsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orcs_app') THEN
        CREATE ROLE orcs_app LOGIN PASSWORD 'orcs_app' NOSUPERUSER NOBYPASSRLS;
      END IF;
    END
    $$;
    GRANT USAGE ON SCHEMA public TO orcs_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO orcs_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orcs_app;
  `);
  await adminClient.sql.end();

  const appUrl = url.replace(/(:\/\/)[^:]+:[^@]+(@)/, "$1orcs_app:orcs_app$2");
  const app = createClient({ url: appUrl, max: 4 });

  // Seed a mission for each org and a `run_test` mission_run under
  // org_a only — the contract suite only writes from org_a; org_b is
  // referenced by the tenancy-denied case which never inserts.
  // (mission_runs.id is the primary key, so a single `run_test` row is
  // all we can have; `withTenant`/RLS isolates org_b reads from it.)
  for (const orgRaw of ["org_a", "org_b"] as const) {
    const orgIdBranded = makeOrgId(orgRaw);
    await withTenant(app.db, orgIdBranded, async (tx) => {
      await tx.insert(missions).values({
        id: `msn_${orgRaw}`,
        orgId: orgRaw,
        title: `Mission for ${orgRaw}`,
        objective: "test",
        context: "",
        constraints: [],
        definitionOfDone: ["done"],
        ownerId: "usr_storage",
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "ready",
        createdBy: "usr_storage",
      });
    });
  }
  await withTenant(app.db, makeOrgId("org_a"), async (tx) => {
    await tx.insert(missionRuns).values({
      id: "run_test",
      orgId: "org_a",
      missionId: "msn_org_a",
      attempt: 1,
      status: "queued",
      sandboxId: null,
      checkpointId: null,
      receiptId: null,
      error: null,
      cancelReason: null,
      startedAt: new Date(),
      endedAt: null,
    });
  });

  return { app };
};
