import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { orgId, userId } from "@orcs-to/core";
import { createClient, withTenant } from "@orcs-to/db";
import {
  approvals,
  auditEvents,
  checkpoints,
  clans,
  memberships,
  missionRuns,
  missions,
  orcs,
  organizations,
  receipts,
  users,
} from "@orcs-to/db/schema";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import type {
  ApprovalResponse,
  CheckpointResponse,
  ClanResponse,
  MissionResponse,
  MissionRunResponse,
  OrcResponse,
  ReceiptResponse,
  RunEventResponse,
} from "./schemas.js";
import { FixedSessionAuthProvider, StubRunEngine } from "./test-helpers.js";

const skip =
  process.env["ORCS_SKIP_API_INTEGRATION"] === "1" ||
  process.env["ORCS_SKIP_DB_INTEGRATION"] === "1";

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

type LiveEnv = {
  readonly container: StartedPostgreSqlContainer;
  readonly db: ReturnType<typeof createClient>["db"];
  readonly sql: ReturnType<typeof createClient>["sql"];
  readonly stop: () => Promise<void>;
};

const seedOrgA = "org_api_a";
const seedOrgB = "org_api_b";
const seedUserA = "usr_api_a";
const seedUserB = "usr_api_b";

const startLive = async (): Promise<LiveEnv> => {
  const container = await new PostgreSqlContainer("postgres:17-alpine")
    .withUsername("orcs")
    .withPassword("orcs")
    .withDatabase("orcs")
    .start();

  const url = container.getConnectionUri();
  const admin = createClient({ url, max: 4 });
  await migrate(admin.db, { migrationsFolder: dbMigrationsFolder() });
  const policySql = await readFile(dbPoliciesFile(), "utf8");
  await admin.sql.unsafe(policySql);

  // Seed two orgs + one user per org + memberships. Routes cross-org
  // tests below verify RLS keeps org B's data invisible to org A.
  await admin.db.insert(organizations).values([
    { id: seedOrgA, name: "Org A", slug: "api-a" },
    { id: seedOrgB, name: "Org B", slug: "api-b" },
  ]);
  await admin.db.insert(users).values([
    { id: seedUserA, email: "api-a@example.test", name: "User A" },
    { id: seedUserB, email: "api-b@example.test", name: "User B" },
  ]);
  await withTenant(admin.db, orgId(seedOrgA), async (tx) => {
    await tx.insert(memberships).values({ orgId: seedOrgA, userId: seedUserA, role: "owner" });
  });
  await withTenant(admin.db, orgId(seedOrgB), async (tx) => {
    await tx.insert(memberships).values({ orgId: seedOrgB, userId: seedUserB, role: "owner" });
  });

  return {
    container,
    db: admin.db,
    sql: admin.sql,
    stop: async () => {
      await admin.sql.end();
      await container.stop();
    },
  };
};

describe.skipIf(skip)("api integration (testcontainers)", () => {
  let live: LiveEnv;
  let engine: StubRunEngine;
  let app: ReturnType<typeof buildApp>;

  const sessionA = {
    userId: userId(seedUserA),
    orgId: orgId(seedOrgA),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  };

  beforeAll(async () => {
    live = await startLive();
    engine = new StubRunEngine();
    app = buildApp({
      authProvider: new FixedSessionAuthProvider(sessionA),
      db: live.db,
      runEngine: engine,
    });
  }, 240_000);

  afterAll(async () => {
    if (live) await live.stop();
  }, 60_000);

  const authHeader = { authorization: "Bearer test-token" } as const;
  const json = { "content-type": "application/json", ...authHeader };

  it("creates a mission, lists it, and reads it back", async () => {
    const create = await app.request("/missions", {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        title: "Round-trip mission",
        objective: "Verify the route surface end-to-end.",
        context: "",
        constraints: [],
        definitionOfDone: ["Routes return what they wrote."],
        riskLevel: "low",
        budget: {
          maxSpendUsd: 1,
          maxSandboxSeconds: 60,
          maxToolCalls: 10,
          maxWallClockSeconds: 300,
        },
        approvalPolicy: { kind: "auto" },
      }),
    });
    expect(create.status).toBe(201);
    const created = (await create.json()) as MissionResponse;
    expect(created.status).toBe("draft");
    expect(created.title).toBe("Round-trip mission");
    expect(created.orgId).toBe(seedOrgA);

    const list = await app.request("/missions?limit=10", { headers: authHeader });
    expect(list.status).toBe(200);
    const listed = (await list.json()) as { items: MissionResponse[]; total: number };
    expect(listed.total).toBeGreaterThanOrEqual(1);
    expect(listed.items.find((m) => m.id === created.id)).toBeDefined();

    const single = await app.request(`/missions/${created.id}`, { headers: authHeader });
    expect(single.status).toBe(200);
    const got = (await single.json()) as MissionResponse;
    expect(got.id).toBe(created.id);
  });

  it("starts a draft mission via the run engine and flips status to running", async () => {
    const create = await app.request("/missions", {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        title: "Startable mission",
        objective: "Dispatch via stub engine.",
        context: "",
        constraints: [],
        definitionOfDone: ["Dispatch happens."],
        riskLevel: "low",
        budget: {
          maxSpendUsd: 1,
          maxSandboxSeconds: 60,
          maxToolCalls: 10,
          maxWallClockSeconds: 300,
        },
        approvalPolicy: { kind: "auto" },
      }),
    });
    const mission = (await create.json()) as MissionResponse;

    engine.starts = [];
    const start = await app.request(`/missions/${mission.id}/start`, {
      method: "POST",
      headers: authHeader,
    });
    expect(start.status).toBe(200);
    const startBody = (await start.json()) as { missionRunId: string; status: string };
    expect(startBody.status).toBe("running");
    expect(engine.starts.length).toBe(1);

    const post = await app.request(`/missions/${mission.id}`, { headers: authHeader });
    const after = (await post.json()) as MissionResponse;
    expect(after.status).toBe("running");
  });

  it("rejects start when mission is already running", async () => {
    const create = await app.request("/missions", {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        title: "Already running",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        riskLevel: "low",
        budget: {
          maxSpendUsd: 1,
          maxSandboxSeconds: 60,
          maxToolCalls: 10,
          maxWallClockSeconds: 300,
        },
        approvalPolicy: { kind: "auto" },
      }),
    });
    const mission = (await create.json()) as MissionResponse;
    await app.request(`/missions/${mission.id}/start`, { method: "POST", headers: authHeader });
    const second = await app.request(`/missions/${mission.id}/start`, {
      method: "POST",
      headers: authHeader,
    });
    expect(second.status).toBe(409);
  });

  it("denies cross-org reads (404 for org B's mission from org A's session)", async () => {
    // Insert a mission directly into org B as the privileged role.
    await withTenant(live.db, orgId(seedOrgB), async (tx) => {
      await tx.insert(missions).values({
        id: "msn_b_only",
        orgId: seedOrgB,
        title: "Org B mission",
        objective: "B",
        context: "",
        constraints: [],
        definitionOfDone: ["B"],
        ownerId: seedUserB,
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "draft",
        createdBy: seedUserB,
      });
    });
    const res = await app.request("/missions/msn_b_only", { headers: authHeader });
    expect(res.status).toBe(404);
  });

  it("approves a checkpoint and signals the run engine", async () => {
    // Seed a mission + run + checkpoint directly so we don't need a
    // running workflow to reach the checkpoint state.
    const missionRowId = "msn_for_checkpoint";
    const runRowId = "run_for_checkpoint";
    const checkpointRowId = "chk_for_checkpoint";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(missions).values({
        id: missionRowId,
        orgId: seedOrgA,
        title: "Has checkpoint",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        ownerId: seedUserA,
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "manual", reviewer: "any-org-member" },
        status: "checkpointed",
        createdBy: seedUserA,
      });
      await tx.insert(missionRuns).values({
        id: runRowId,
        orgId: seedOrgA,
        missionId: missionRowId,
        attempt: 1,
        status: "checkpointed",
        sandboxId: "sbx_test",
        checkpointId: checkpointRowId,
        receiptId: null,
        error: null,
        cancelReason: null,
        startedAt: new Date(),
        endedAt: null,
      });
      await tx.insert(checkpoints).values({
        id: checkpointRowId,
        orgId: seedOrgA,
        missionRunId: runRowId,
        reason: "manual-pause",
        summary: "Test checkpoint",
        evidence: [],
        requiredReviewer: "any-org-member",
        outcome: "pending",
      });
    });

    engine.resumes = [];
    const res = await app.request(`/checkpoints/${checkpointRowId}/approve`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ note: "looks good" }),
    });
    expect(res.status).toBe(200);
    const approval = (await res.json()) as ApprovalResponse;
    expect(approval.outcome).toBe("approved");
    expect(approval.note).toBe("looks good");
    expect(engine.resumes.length).toBe(1);
    expect(engine.resumes[0]?.missionRunId).toBe(runRowId);

    // Re-approve fails (already resolved).
    const second = await app.request(`/checkpoints/${checkpointRowId}/approve`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({}),
    });
    expect(second.status).toBe(409);
  });

  it("rejects a checkpoint and writes an Approval row but does not signal", async () => {
    const missionRowId = "msn_for_reject";
    const runRowId = "run_for_reject";
    const checkpointRowId = "chk_for_reject";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(missions).values({
        id: missionRowId,
        orgId: seedOrgA,
        title: "Has rejectable checkpoint",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        ownerId: seedUserA,
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "manual", reviewer: "any-org-member" },
        status: "checkpointed",
        createdBy: seedUserA,
      });
      await tx.insert(missionRuns).values({
        id: runRowId,
        orgId: seedOrgA,
        missionId: missionRowId,
        attempt: 1,
        status: "checkpointed",
        sandboxId: "sbx_test_2",
        checkpointId: checkpointRowId,
        receiptId: null,
        error: null,
        cancelReason: null,
        startedAt: new Date(),
        endedAt: null,
      });
      await tx.insert(checkpoints).values({
        id: checkpointRowId,
        orgId: seedOrgA,
        missionRunId: runRowId,
        reason: "manual-pause",
        summary: "To reject",
        evidence: [],
        requiredReviewer: "any-org-member",
        outcome: "pending",
      });
    });

    engine.resumes = [];
    const res = await app.request(`/checkpoints/${checkpointRowId}/reject`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ note: "no" }),
    });
    expect(res.status).toBe(200);
    const approval = (await res.json()) as ApprovalResponse;
    expect(approval.outcome).toBe("rejected");
    expect(engine.resumes.length).toBe(0);

    const rows = await withTenant(live.db, orgId(seedOrgA), async (tx) =>
      tx.select().from(approvals).where(eq(approvals.checkpointId, checkpointRowId)),
    );
    expect(rows.length).toBe(1);
  });

  it("returns 404 for receipt before one is written, 200 once it exists", async () => {
    const missionRowId = "msn_for_receipt";
    const runRowId = "run_for_receipt";
    const receiptRowId = "rct_for_receipt";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(missions).values({
        id: missionRowId,
        orgId: seedOrgA,
        title: "Has receipt",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        ownerId: seedUserA,
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "succeeded",
        createdBy: seedUserA,
      });
      await tx.insert(missionRuns).values({
        id: runRowId,
        orgId: seedOrgA,
        missionId: missionRowId,
        attempt: 1,
        status: "succeeded",
        sandboxId: null,
        checkpointId: null,
        receiptId: receiptRowId,
        error: null,
        cancelReason: null,
        startedAt: new Date(),
        endedAt: new Date(),
      });
    });

    const before = await app.request(`/missions/${missionRowId}/receipt`, {
      headers: authHeader,
    });
    expect(before.status).toBe(404);

    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(receipts).values({
        id: receiptRowId,
        orgId: seedOrgA,
        missionId: missionRowId,
        missionRunId: runRowId,
        plan: ["step-1"],
        actions: [],
        artifactIds: [],
        approvalIds: [],
        costs: {
          modelTokensInput: 1,
          modelTokensOutput: 1,
          modelCostUsd: 0,
          sandboxSeconds: 0,
          sandboxCostUsd: 0,
          toolCalls: 0,
          storageBytes: 0,
          totalUsd: 0,
        },
        modelTokensInput: 1,
        modelTokensOutput: 1,
        sandboxSeconds: 0,
        toolCalls: 0,
        storageBytes: 0,
        totalUsd: 0,
        risks: [],
        finalAnswer: "done",
        authoredBy: "system",
      });
    });

    const after = await app.request(`/missions/${missionRowId}/receipt`, {
      headers: authHeader,
    });
    expect(after.status).toBe(200);
    const body = (await after.json()) as ReceiptResponse;
    expect(body.id).toBe(receiptRowId);
    expect(body.finalAnswer).toBe("done");
  });

  it("lists checkpoints for a mission and the runs for a mission", async () => {
    const list = await app.request("/missions/msn_for_checkpoint/checkpoints", {
      headers: authHeader,
    });
    expect(list.status).toBe(200);
    const body = (await list.json()) as { items: CheckpointResponse[] };
    expect(body.items.length).toBeGreaterThanOrEqual(1);

    const runs = await app.request("/missions/msn_for_checkpoint/runs", {
      headers: authHeader,
    });
    expect(runs.status).toBe(200);
    const runsBody = (await runs.json()) as { items: MissionRunResponse[] };
    expect(runsBody.items.length).toBeGreaterThanOrEqual(1);
  });

  it("cancels a running mission and updates status to cancelled", async () => {
    const create = await app.request("/missions", {
      method: "POST",
      headers: json,
      body: JSON.stringify({
        title: "To cancel",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        riskLevel: "low",
        budget: {
          maxSpendUsd: 1,
          maxSandboxSeconds: 60,
          maxToolCalls: 10,
          maxWallClockSeconds: 300,
        },
        approvalPolicy: { kind: "auto" },
      }),
    });
    const mission = (await create.json()) as MissionResponse;
    await app.request(`/missions/${mission.id}/start`, {
      method: "POST",
      headers: authHeader,
    });

    const cancel = await app.request(`/missions/${mission.id}/cancel`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ reason: "test" }),
    });
    expect(cancel.status).toBe(200);
    const afterRes = await app.request(`/missions/${mission.id}`, { headers: authHeader });
    const after = (await afterRes.json()) as MissionResponse;
    expect(after.status).toBe("cancelled");
  });

  it("lists clans for the active org and returns a single clan by id", async () => {
    const clanRowId = "clan_listing";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(clans).values({
        id: clanRowId,
        orgId: seedOrgA,
        name: "Engineering",
        purpose: "Ship code.",
        members: ["orc_a", "orc_b"],
        chainOfCommand: { kind: "mesh" },
        escalationPolicy: { kind: "fail-fast" },
      });
    });

    const list = await app.request("/clans", { headers: authHeader });
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { items: ClanResponse[] };
    expect(listBody.items.find((c) => c.id === clanRowId)).toBeDefined();

    const single = await app.request(`/clans/${clanRowId}`, { headers: authHeader });
    expect(single.status).toBe(200);
    const got = (await single.json()) as ClanResponse;
    expect(got.id).toBe(clanRowId);
    expect(got.members).toEqual(["orc_a", "orc_b"]);

    const missing = await app.request("/clans/clan_does_not_exist", { headers: authHeader });
    expect(missing.status).toBe(404);
  });

  it("denies cross-org clan reads (404 for org B's clan from org A's session)", async () => {
    await withTenant(live.db, orgId(seedOrgB), async (tx) => {
      await tx.insert(clans).values({
        id: "clan_b_only",
        orgId: seedOrgB,
        name: "B clan",
        purpose: "B",
        members: [],
        chainOfCommand: { kind: "mesh" },
        escalationPolicy: { kind: "fail-fast" },
      });
    });
    const res = await app.request("/clans/clan_b_only", { headers: authHeader });
    expect(res.status).toBe(404);
  });

  it("lists orcs for the active org and returns a single orc by id", async () => {
    const orcRowId = "orc_listing";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(orcs).values({
        id: orcRowId,
        orgId: seedOrgA,
        name: "claude-eng",
        role: "Engineer",
        runtime: "claude-code",
        clanId: null,
        capabilities: ["typescript"],
        toolIds: [],
        skillIds: [],
        permissions: ["repo:read"],
        memoryScope: "mission",
        costModel: { estimatedCostPerMissionUsd: 0.5, billingUnit: "per-token" },
      });
    });

    const list = await app.request("/orcs", { headers: authHeader });
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { items: OrcResponse[] };
    expect(listBody.items.find((o) => o.id === orcRowId)).toBeDefined();

    const single = await app.request(`/orcs/${orcRowId}`, { headers: authHeader });
    expect(single.status).toBe(200);
    const got = (await single.json()) as OrcResponse;
    expect(got.runtime).toBe("claude-code");
    expect(got.costModel.billingUnit).toBe("per-token");

    const missing = await app.request("/orcs/orc_does_not_exist", { headers: authHeader });
    expect(missing.status).toBe(404);
  });

  it("lists receipts for the active org with pagination and a since filter", async () => {
    const list = await app.request("/receipts?limit=10", { headers: authHeader });
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as {
      items: ReceiptResponse[];
      total: number;
      limit: number;
      offset: number;
    };
    expect(listBody.limit).toBe(10);
    expect(listBody.offset).toBe(0);
    // rcp_for_receipt was seeded earlier in this suite.
    expect(listBody.items.find((r) => r.id === "rcp_for_receipt")).toBeDefined();

    // since=now+1h leaves zero matches.
    const since = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const empty = await app.request(`/receipts?since=${encodeURIComponent(since)}`, {
      headers: authHeader,
    });
    expect(empty.status).toBe(200);
    const emptyBody = (await empty.json()) as { items: ReceiptResponse[] };
    expect(emptyBody.items).toEqual([]);
  });

  it("lists approvals across all checkpoints of a mission", async () => {
    // msn_for_checkpoint was seeded earlier and has one approved approval row.
    const res = await app.request("/missions/msn_for_checkpoint/approvals", {
      headers: authHeader,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: ApprovalResponse[] };
    expect(body.items.length).toBeGreaterThanOrEqual(1);
    expect(body.items[0]?.outcome).toBe("approved");

    const missing = await app.request("/missions/msn_does_not_exist/approvals", {
      headers: authHeader,
    });
    expect(missing.status).toBe(404);
  });

  it("lists run events sourced from audit_events for a mission run", async () => {
    const missionRowId = "msn_for_events";
    const runRowId = "run_for_events";
    await withTenant(live.db, orgId(seedOrgA), async (tx) => {
      await tx.insert(missions).values({
        id: missionRowId,
        orgId: seedOrgA,
        title: "Has events",
        objective: "x",
        context: "",
        constraints: [],
        definitionOfDone: ["x"],
        ownerId: seedUserA,
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "running",
        createdBy: seedUserA,
      });
      await tx.insert(missionRuns).values({
        id: runRowId,
        orgId: seedOrgA,
        missionId: missionRowId,
        attempt: 1,
        status: "running",
        sandboxId: "sbx_events",
        checkpointId: null,
        receiptId: null,
        error: null,
        cancelReason: null,
        startedAt: new Date(),
        endedAt: null,
      });
      await tx.insert(auditEvents).values([
        {
          id: "evt_started",
          orgId: seedOrgA,
          actorRef: "system",
          action: "mission_run.started",
          payload: {},
          resource: `mission_run:${runRowId}`,
        },
        {
          id: "evt_checkpoint",
          orgId: seedOrgA,
          actorRef: "system",
          action: "mission_run.checkpoint",
          payload: { checkpointId: "ckp_events" },
          resource: `mission_run:${runRowId}`,
        },
        {
          id: "evt_unrelated",
          orgId: seedOrgA,
          actorRef: "system",
          action: "tool.invoked",
          payload: {},
          resource: `mission_run:${runRowId}`,
        },
      ]);
    });

    const res = await app.request(`/missions/${missionRowId}/runs/${runRowId}/events`, {
      headers: authHeader,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: RunEventResponse[] };
    // Two known kinds (started, checkpoint); the unrelated audit row is filtered out.
    expect(body.items).toHaveLength(2);
    expect(body.items[0]?.kind).toBe("started");
    expect(body.items[1]?.kind).toBe("checkpoint");
    expect(body.items[1]?.checkpointId).toBe("ckp_events");

    const missingRun = await app.request(`/missions/${missionRowId}/runs/run_x/events`, {
      headers: authHeader,
    });
    expect(missingRun.status).toBe(404);
  });
});
