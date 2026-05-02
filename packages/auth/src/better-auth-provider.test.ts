import { isErr, orgId, userId } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { describe, expect, it } from "vitest";
import { BetterAuthProvider } from "./better-auth-provider.js";
import type { BetterAuth } from "./better-auth.js";

/**
 * Unit tests that exercise `BetterAuthProvider` with stub deps. The full
 * `runAuthProviderContract` suite runs against a live testcontainers
 * backend in `test/integration.test.ts`; here we cover the branches that
 * do not require a real DB to fire.
 */

const stubAuth = (overrides?: {
  getSession?: () => Promise<unknown>;
}): BetterAuth =>
  ({
    api: {
      getSession: overrides?.getSession ?? (async () => null),
    },
  }) as unknown as BetterAuth;

const dbReturning = <T>(rows: T[]): OrcsDb => {
  const limitable = Object.assign(Promise.resolve(rows), {
    limit: async () => rows,
  });
  return {
    select: () => ({
      from: () => ({
        where: () => limitable,
      }),
    }),
  } as unknown as OrcsDb;
};

const emptyDb = dbReturning<never>([]);

describe("BetterAuthProvider unit", () => {
  it("resolveSession returns invalid when getSession returns null", async () => {
    const provider = new BetterAuthProvider({ auth: stubAuth(), db: emptyDb });
    const result = await provider.resolveSession({ token: "anything" });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toBe("invalid");
    }
  });

  it("resolveSession returns invalid when getSession throws", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth({
        getSession: async () => {
          throw new Error("kapow");
        },
      }),
      db: emptyDb,
    });
    const result = await provider.resolveSession({ token: "anything" });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toBe("invalid");
    }
  });

  it("resolveSession returns expired when session.expiresAt is in the past", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth({
        getSession: async () => ({
          session: {
            userId: "usr_1",
            expiresAt: new Date(Date.now() - 60_000),
            activeOrgId: "org_1",
          },
        }),
      }),
      db: emptyDb,
    });
    const result = await provider.resolveSession({ token: "expired-token" });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toBe("expired");
    }
  });

  it("resolveSession returns revoked when user has no memberships and no session activeOrgId", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth({
        getSession: async () => ({
          session: {
            userId: "usr_orphan",
            expiresAt: new Date(Date.now() + 3_600_000),
            activeOrgId: null,
          },
        }),
      }),
      db: emptyDb,
    });
    const result = await provider.resolveSession({ token: "valid-but-orphan" });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toBe("revoked");
    }
  });

  it("resolveSession returns invalid when AbortSignal is already aborted", async () => {
    const provider = new BetterAuthProvider({ auth: stubAuth(), db: emptyDb });
    const controller = new AbortController();
    controller.abort();
    const result = await provider.resolveSession({ token: "x", signal: controller.signal });
    expect(isErr(result)).toBe(true);
  });

  it("listMemberships returns an empty array when DB has no rows", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning<never>([]),
    });
    const result = await provider.listMemberships({ userId: userId("usr_1") });
    expect(result).toEqual([]);
  });

  it("listMemberships returns mapped rows when DB has memberships", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning([{ orgId: "org_1", userId: "usr_1", role: "admin" as const }]),
    });
    const result = await provider.listMemberships({ userId: userId("usr_1") });
    expect(result).toHaveLength(1);
    expect(result[0]?.role).toBe("admin");
  });

  it("hasPermission returns false when user has no membership in org", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning<never>([]),
    });
    const allowed = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "read",
      resource: "mission/m1",
    });
    expect(allowed).toBe(false);
  });

  it("hasPermission returns true for owner regardless of action", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning([{ role: "owner" as const }]),
    });
    const allowed = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "delete",
      resource: "mission/m1",
    });
    expect(allowed).toBe(true);
  });

  it("hasPermission limits viewer to read-style actions", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning([{ role: "viewer" as const }]),
    });
    const canRead = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "read",
      resource: "mission/m1",
    });
    const canWrite = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "write",
      resource: "mission/m1",
    });
    expect(canRead).toBe(true);
    expect(canWrite).toBe(false);
  });

  it("hasPermission allows member to write but not unknown actions", async () => {
    const provider = new BetterAuthProvider({
      auth: stubAuth(),
      db: dbReturning([{ role: "member" as const }]),
    });
    const canWrite = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "write",
      resource: "mission/m1",
    });
    const canEsoteric = await provider.hasPermission({
      userId: userId("usr_1"),
      orgId: orgId("org_1"),
      action: "publish-podcast",
      resource: "mission/m1",
    });
    expect(canWrite).toBe(true);
    expect(canEsoteric).toBe(false);
  });
});
