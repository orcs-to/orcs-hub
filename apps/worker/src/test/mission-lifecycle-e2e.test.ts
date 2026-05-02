import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { MemoryDockerSandboxProvider } from "@orcs-to/adapter-docker";
import { InMemoryToolsRepository, McpToolProvider } from "@orcs-to/adapter-mcp";
import { BetterAuthProvider, createBetterAuth } from "@orcs-to/auth";
import { type Mission, NoopAgentAdapter, missionId, orgId, userId } from "@orcs-to/core";
import { createClient, withTenant } from "@orcs-to/db";
import { memberships, missionRuns, missions, organizations } from "@orcs-to/db/schema";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createActivities } from "../activities.js";
import { TemporalRunEngine } from "../temporal-run-engine.js";
import { ORCS_TASK_QUEUE } from "../types.js";

const skip = process.env["ORCS_SKIP_E2E"] === "1";

const here = dirname(fileURLToPath(import.meta.url));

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

type StubMcpServer = {
  readonly clientTransport: Transport;
  readonly server: McpServer;
  stop: () => Promise<void>;
};

/**
 * Boot a tiny in-process MCP server exposing a single `echo` tool.
 * Mirrors `packages/adapters/mcp/src/test/in-process-server.ts` — that
 * helper is not exported from the public surface of `@orcs-to/adapter-mcp`,
 * so the smoke test owns its own copy. Keeping it inline avoids
 * depending on internal package layout.
 */
const startStubMcpServer = async (): Promise<StubMcpServer> => {
  const server = new McpServer({ name: "stub-mcp-server", version: "0.0.1" });
  server.registerTool(
    "echo",
    {
      description: "Echo a message a configurable number of times.",
      inputSchema: {
        message: z.string(),
        count: z.number().int().positive().optional(),
      },
    },
    async ({ message, count }) => {
      const repeats = count ?? 1;
      return {
        content: [
          {
            type: "text" as const,
            text: Array.from({ length: repeats }, () => message).join(" "),
          },
        ],
      };
    },
  );
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  return {
    clientTransport,
    server,
    stop: async () => {
      await server.close();
    },
  };
};

type LiveEnv = {
  readonly container: StartedPostgreSqlContainer;
  readonly db: ReturnType<typeof createClient>["db"];
  readonly sql: ReturnType<typeof createClient>["sql"];
  readonly env: TestWorkflowEnvironment;
  readonly worker: Worker;
  readonly workerRun: Promise<void>;
  readonly stub: StubMcpServer;
  readonly engine: TemporalRunEngine;
  readonly toolProvider: McpToolProvider;
  readonly authProvider: BetterAuthProvider;
  readonly sandboxProvider: MemoryDockerSandboxProvider;
  readonly seededOrgId: string;
  readonly seededUserId: string;
  readonly seededMission: Mission;
  readonly stop: () => Promise<void>;
};

const seedOrgId = "org_smoke_e2e";

const buildSeedMission = (orgIdValue: string, userIdValue: string): Mission => ({
  id: missionId(`msn_smoke_${Date.now().toString(36)}`),
  orgId: orgId(orgIdValue),
  title: "Mission lifecycle smoke",
  objective: "Verify the integrated mission lifecycle round-trips end-to-end.",
  context: "Smoke test fixture — exercises real Temporal + Postgres + MCP + auth.",
  constraints: [],
  definitionOfDone: ["Workflow reaches succeeded with a receipt id."],
  owner: userId(userIdValue),
  assignee: null,
  riskLevel: "low",
  budget: {
    maxSpendUsd: 1,
    maxSandboxSeconds: 60,
    maxToolCalls: 10,
    maxWallClockSeconds: 300,
  },
  deadline: null,
  approvalPolicy: { kind: "manual", reviewer: "any-org-member" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const startEnv = async (): Promise<LiveEnv> => {
  // Boot ephemeral Postgres + apply migrations + RLS policies.
  const container = await new PostgreSqlContainer("postgres:17-alpine")
    .withUsername("orcs")
    .withPassword("orcs")
    .withDatabase("orcs")
    .start();

  const url = container.getConnectionUri();
  const adminClient = createClient({ url, max: 4 });
  await migrate(adminClient.db, { migrationsFolder: dbMigrationsFolder() });
  const policySql = await readFile(dbPoliciesFile(), "utf8");
  await adminClient.sql.unsafe(policySql);

  // Stay on the privileged testcontainers role for the smoke. Better Auth
  // needs unrestricted access to the auth tables, and the worker activities
  // run their writes via `withTenant(...)` which sets `orcs.org_id` for
  // the duration of the transaction. The tenancy-enforcement posture is
  // exercised by the @orcs-to/db rls tests; this smoke proves wiring.

  // Better Auth — sign up the seed user.
  const auth = createBetterAuth({
    db: adminClient.db,
    secret: "smoke-secret-do-not-use-in-production",
    baseUrl: "http://localhost:3000",
  });
  const authProvider = new BetterAuthProvider({ auth, db: adminClient.db });

  // Seed the org row first (no RLS on `organizations`).
  await adminClient.db.insert(organizations).values({
    id: seedOrgId,
    name: "Smoke E2E Org",
    slug: "smoke-e2e",
  });

  // Better Auth signup creates the user row.
  const signUp = (await auth.api.signUpEmail({
    body: {
      name: "Smoke User",
      email: "smoke@example.test",
      password: "supersecret123",
    },
    returnHeaders: true,
  })) as {
    headers: Headers;
    response: { user: { id: string; email: string } };
  };
  const seededUserId = signUp.response.user.id;

  // Insert membership inside withTenant so RLS-scoped writes go through
  // the same path the API uses. Then insert the mission row.
  await withTenant(adminClient.db, orgId(seedOrgId), async (tx) => {
    await tx.insert(memberships).values({
      orgId: seedOrgId,
      userId: seededUserId,
      role: "owner",
    });
  });

  const seededMission = buildSeedMission(seedOrgId, seededUserId);
  await withTenant(adminClient.db, orgId(seedOrgId), async (tx) => {
    await tx.insert(missions).values({
      id: seededMission.id,
      orgId: seedOrgId,
      title: seededMission.title,
      objective: seededMission.objective,
      context: seededMission.context,
      constraints: seededMission.constraints as readonly string[],
      definitionOfDone: seededMission.definitionOfDone as readonly string[],
      ownerId: seededUserId,
      assignee: null,
      riskLevel: seededMission.riskLevel,
      budgetMaxSpendUsd: seededMission.budget.maxSpendUsd,
      budgetMaxSandboxSeconds: seededMission.budget.maxSandboxSeconds,
      budgetMaxToolCalls: seededMission.budget.maxToolCalls,
      budgetMaxWallClockSeconds: seededMission.budget.maxWallClockSeconds,
      deadline: null,
      approvalPolicy: seededMission.approvalPolicy,
      status: "ready",
      createdBy: seededUserId,
    });
  });

  // Real MCP stub server + real McpToolProvider.
  const stub = await startStubMcpServer();
  const toolsRepo = new InMemoryToolsRepository();
  const toolProvider = new McpToolProvider({
    repository: toolsRepo,
    servers: [
      {
        name: "stub",
        transport: "in-memory",
        clientTransport: stub.clientTransport,
      },
    ],
  });

  // Real (memory-backed, but full Docker-shape) sandbox provider.
  const sandboxProvider = new MemoryDockerSandboxProvider();

  // Self-contained Temporal env + worker.
  const tEnv = await TestWorkflowEnvironment.createLocal();
  const activities = createActivities({
    db: adminClient.db,
    sandbox: sandboxProvider,
    agent: new NoopAgentAdapter(),
  });
  const worker = await Worker.create({
    connection: tEnv.nativeConnection,
    taskQueue: ORCS_TASK_QUEUE,
    workflowsPath: resolve(here, "..", "workflows.ts"),
    activities,
  });
  const workerRun = worker.run();

  const engine = new TemporalRunEngine({ client: tEnv.client, pollIntervalMs: 50 });

  const stop = async () => {
    worker.shutdown();
    await workerRun.catch(() => undefined);
    await tEnv.teardown();
    await toolProvider.close();
    await stub.stop();
    await adminClient.sql.end();
    await container.stop();
  };

  return {
    container,
    db: adminClient.db,
    sql: adminClient.sql,
    env: tEnv,
    worker,
    workerRun,
    stub,
    engine,
    toolProvider,
    authProvider,
    sandboxProvider,
    seededOrgId: seedOrgId,
    seededUserId,
    seededMission,
    stop,
  };
};

describe.skipIf(skip)("Mission lifecycle integration smoke (e2e)", () => {
  let live: LiveEnv;

  beforeAll(async () => {
    live = await startEnv();
  }, 240_000);

  afterAll(async () => {
    if (live) await live.stop();
  }, 60_000);

  it("McpToolProvider lists the stub server's echo tool for the seeded org", async () => {
    const tools = await live.toolProvider.list({ orgId: orgId(live.seededOrgId) });
    expect(tools.length).toBeGreaterThanOrEqual(1);
    const echo = tools.find((t) => t.name === "echo");
    expect(echo).toBeDefined();
    expect(echo?.protocol).toBe("mcp");
  });

  it("BetterAuthProvider rejects an obviously invalid token", async () => {
    const result = await live.authProvider.resolveSession({
      token: "not-a-real-token",
    });
    expect(result.ok).toBe(false);
  });

  it("walks a mission through start → checkpoint → approval → completion", async () => {
    const start = await live.engine.start({ mission: live.seededMission });
    expect(start.ok).toBe(true);
    if (!start.ok) throw new Error(`start failed: ${JSON.stringify(start.error)}`);
    const runId = start.value;

    const events: string[] = [];
    let receiptIdFromEvent: string | null = null;
    const ac = new AbortController();
    const timeoutHandle = setTimeout(() => ac.abort(), 60_000);

    try {
      for await (const ev of live.engine.observe({ missionRunId: runId, signal: ac.signal })) {
        events.push(ev.kind);
        if (ev.kind === "checkpoint") {
          const resumed = await live.engine.resume({ missionRunId: runId });
          expect(resumed.ok).toBe(true);
        }
        if (ev.kind === "completed") {
          receiptIdFromEvent = ev.receiptId;
          break;
        }
        if (ev.kind === "failed" || ev.kind === "cancelled") {
          break;
        }
      }
    } finally {
      clearTimeout(timeoutHandle);
    }

    expect(events).toContain("started");
    expect(events).toContain("checkpoint");
    expect(events).toContain("completed");
    expect(receiptIdFromEvent).toBeTruthy();

    // Assert the durable mission_runs row reflects the full lifecycle.
    const rows = await withTenant(live.db, orgId(live.seededOrgId), async (tx) =>
      tx
        .select()
        .from(missionRuns)
        .where(and(eq(missionRuns.id, runId), eq(missionRuns.orgId, live.seededOrgId))),
    );
    expect(rows.length).toBe(1);
    const row = rows[0];
    if (!row) throw new Error("mission_runs row not found");
    expect(row.status).toBe("succeeded");
    expect(row.sandboxId).not.toBeNull();
    expect(row.checkpointId).not.toBeNull();
    expect(row.receiptId).not.toBeNull();
    expect(row.endedAt).not.toBeNull();
  }, 90_000);
});
