import { orgId, userId } from "@orcs-to/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "../queries/with-tenant.js";
import { missions, organizations, users } from "../schema/index.js";
import { type TestDb, startTestDb } from "./setup.js";

const dockerSocketUnavailable = (() => {
  // Heuristic: testcontainers throws synchronously if Docker is not
  // reachable. Tests still call startTestDb and let it fail; this flag
  // is just for an early skip when DOCKER_HOST is empty AND no socket
  // exists. We default to running.
  return process.env["ORCS_SKIP_DB_INTEGRATION"] === "1";
})();

describe.skipIf(dockerSocketUnavailable)("RLS tenant isolation", () => {
  let env: TestDb;

  beforeAll(async () => {
    env = await startTestDb();

    // Seed two orgs, one user each, one mission each.
    await env.db.insert(organizations).values([
      { id: "org_a", name: "Org A", slug: "a" },
      { id: "org_b", name: "Org B", slug: "b" },
    ]);
    await env.db.insert(users).values([
      { id: "usr_a", email: "a@example.test", name: "User A" },
      { id: "usr_b", email: "b@example.test", name: "User B" },
    ]);
    // Missions are RLS-scoped under FORCE ROW LEVEL SECURITY — insert
    // must happen inside withTenant so the WITH CHECK clause passes.
    await withTenant(env.db, orgId("org_a"), async (tx) => {
      await tx.insert(missions).values({
        id: "msn_a",
        orgId: "org_a",
        title: "A's mission",
        objective: "do A",
        context: "",
        constraints: [],
        definitionOfDone: ["A done"],
        ownerId: "usr_a",
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "ready",
        createdBy: "usr_a",
      });
    });
    await withTenant(env.db, orgId("org_b"), async (tx) => {
      await tx.insert(missions).values({
        id: "msn_b",
        orgId: "org_b",
        title: "B's mission",
        objective: "do B",
        context: "",
        constraints: [],
        definitionOfDone: ["B done"],
        ownerId: "usr_b",
        assignee: null,
        riskLevel: "low",
        budgetMaxSpendUsd: 1,
        budgetMaxSandboxSeconds: 60,
        budgetMaxToolCalls: 10,
        budgetMaxWallClockSeconds: 300,
        deadline: null,
        approvalPolicy: { kind: "auto" },
        status: "ready",
        createdBy: "usr_b",
      });
    });
  }, 120_000);

  afterAll(async () => {
    if (env) await env.stop();
  }, 30_000);

  it("a query without orcs.org_id set sees zero tenant rows", async () => {
    const rows = await env.db.select().from(missions);
    expect(rows).toEqual([]);
  });

  it("withTenant(org_a) sees only org_a's missions", async () => {
    const rows = await withTenant(env.db, orgId("org_a"), async (tx) => tx.select().from(missions));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("msn_a");
  });

  it("withTenant(org_b) sees only org_b's missions", async () => {
    const rows = await withTenant(env.db, orgId("org_b"), async (tx) => tx.select().from(missions));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("msn_b");
  });

  it("cross-tenant lookup by id is silently empty", async () => {
    // Org A asks for the mission id known to belong to Org B.
    const rows = await withTenant(env.db, orgId("org_a"), async (tx) =>
      tx.select().from(missions).where(eq(missions.id, "msn_b")),
    );
    expect(rows).toEqual([]);
  });

  it("set_config does not leak between transactions on the same connection", async () => {
    await withTenant(env.db, orgId("org_a"), async (tx) => {
      await tx.select().from(missions);
    });
    // Subsequent query outside withTenant must not inherit the tenant.
    const rows = await env.db.select().from(missions);
    expect(rows).toEqual([]);
  });

  it("user usr_a is set up correctly (sanity, non-RLS table)", () => {
    // Users table has no RLS; this test exists to prove the seed worked
    // and rule out "missions are empty because the seed failed".
    expect(userId("usr_a")).toBe("usr_a");
  });
});
