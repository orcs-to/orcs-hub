import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { isErr, isOk, orgId, runAuthProviderContract, userId } from "@orcs-to/core";
import { createClient, withTenant } from "@orcs-to/db";
import { memberships, organizations, users } from "@orcs-to/db/schema";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BetterAuthProvider } from "../better-auth-provider.js";
import { type BetterAuth, createBetterAuth } from "../better-auth.js";
import { tokenFromHeaders } from "../token.js";

const skipIntegration = process.env["ORCS_SKIP_AUTH_INTEGRATION"] === "1";

/**
 * Resolve `@orcs-to/db`'s drizzle migrations folder. We import it via
 * `createRequire` so the test does not depend on the relative path
 * shape of the workspace layout.
 */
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
  readonly auth: BetterAuth;
  readonly provider: BetterAuthProvider;
  readonly stop: () => Promise<void>;
};

const startEnv = async (): Promise<LiveEnv> => {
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

  // Stay on the privileged role for the test. Better Auth needs to
  // INSERT/SELECT on the auth tables (which are not RLS'd) and our
  // seeded memberships go in via `withTenant`. Running as the SUPERUSER
  // testcontainers role keeps the test simple; production posture is
  // enforced in the @orcs-to/db tests.

  const auth = createBetterAuth({
    db: adminClient.db,
    secret: "test-secret-do-not-use-in-production-please",
    baseUrl: "http://localhost:3000",
  });

  const provider = new BetterAuthProvider({ auth, db: adminClient.db });

  return {
    container,
    db: adminClient.db,
    sql: adminClient.sql,
    auth,
    provider,
    stop: async () => {
      await adminClient.sql.end();
      await container.stop();
    },
  };
};

describe.skipIf(skipIntegration)("BetterAuthProvider integration", () => {
  let env: LiveEnv;

  beforeAll(async () => {
    env = await startEnv();

    // Seed an org and grant the soon-to-be-signed-up user a membership.
    // The user row itself is created by Better Auth during sign-up; we
    // pre-stage the org + the membership row keyed on the email-derived
    // user id will not work (Better Auth picks the id), so we wait for
    // sign-up to complete and seed memberships afterwards.
    await env.db.insert(organizations).values({
      id: "org_integration",
      name: "Integration Org",
      slug: "integration",
    });
  }, 180_000);

  afterAll(async () => {
    if (env) await env.stop();
  }, 60_000);

  it("sign-up via Better Auth creates a user row in the existing users table", async () => {
    const result = (await env.auth.api.signUpEmail({
      body: {
        name: "Integration User",
        email: "integration@example.test",
        password: "supersecret123",
      },
      returnHeaders: true,
    })) as {
      headers: Headers;
      response: { user: { id: string; email: string } };
    };
    expect(result.response.user.email).toBe("integration@example.test");
    const rows = await env.db.select().from(users);
    expect(rows.find((r) => r.email === "integration@example.test")).toBeDefined();
  });

  it("resolveSession on a freshly signed-in token returns the user + active org", async () => {
    // Seed the membership now that the user exists.
    const userRows = await env.db.select().from(users);
    const userRow = userRows.find((r) => r.email === "integration@example.test");
    if (!userRow) throw new Error("seed user not found");
    await withTenant(env.db, orgId("org_integration"), async (tx) => {
      await tx.insert(memberships).values({
        orgId: "org_integration",
        userId: userRow.id,
        role: "owner",
      });
    });

    const signIn = (await env.auth.api.signInEmail({
      body: {
        email: "integration@example.test",
        password: "supersecret123",
      },
      returnHeaders: true,
    })) as {
      headers: Headers;
    };

    // The signed cookie comes back via Set-Cookie. Extract the token
    // value from the Set-Cookie header (Better Auth signs values, so we
    // pass the full cookie string back through `headersFromToken` via a
    // round-trip Headers object).
    const setCookie = signIn.headers.get("set-cookie");
    if (!setCookie) throw new Error("no set-cookie returned");
    // Build a Headers object that mimics what a browser would echo back
    // on the next request: `Cookie: <name>=<value>` for the session
    // cookie. We extract just the `name=value` segment from Set-Cookie.
    const sessionCookieSegment = setCookie.split(";")[0];
    if (!sessionCookieSegment) throw new Error("malformed set-cookie");
    const cookieHeaders = new Headers({ cookie: sessionCookieSegment });
    const token = tokenFromHeaders(cookieHeaders);
    if (!token) throw new Error("could not extract session token");

    const resolved = await env.provider.resolveSession({ token });
    expect(isOk(resolved)).toBe(true);
    if (isOk(resolved)) {
      expect(resolved.value.userId).toBe(userRow.id);
      expect(resolved.value.orgId).toBe("org_integration");
      expect(resolved.value.expiresAt.getTime()).toBeGreaterThan(Date.now());
    }
  });

  it("listMemberships returns the seeded membership", async () => {
    const userRows = await env.db.select().from(users);
    const userRow = userRows.find((r) => r.email === "integration@example.test");
    if (!userRow) throw new Error("seed user not found");
    const out = await env.provider.listMemberships({ userId: userId(userRow.id) });
    expect(out).toHaveLength(1);
    expect(out[0]?.orgId).toBe("org_integration");
    expect(out[0]?.role).toBe("owner");
  });

  it("hasPermission grants owner full access in their org", async () => {
    const userRows = await env.db.select().from(users);
    const userRow = userRows.find((r) => r.email === "integration@example.test");
    if (!userRow) throw new Error("seed user not found");
    const ok1 = await env.provider.hasPermission({
      userId: userId(userRow.id),
      orgId: orgId("org_integration"),
      action: "delete",
      resource: "mission/m1",
    });
    expect(ok1).toBe(true);
  });

  it("resolveSession on a bogus token returns invalid", async () => {
    const result = await env.provider.resolveSession({ token: "totally-not-a-real-token" });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(["invalid", "expired", "revoked"]).toContain(result.error);
    }
  });

  // Run the official AuthProvider contract suite against the live
  // provider. The factory closes over the env captured in beforeAll.
  describe("contract", () => {
    runAuthProviderContract(() => env.provider);
  });
});
