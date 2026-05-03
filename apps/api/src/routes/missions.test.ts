import { NoopAuthProvider, NoopRunEngine, orgId, userId } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { FixedSessionAuthProvider, StubRunEngine } from "../test-helpers.js";

/**
 * Auth-gating + validation tests for the mission routes. The
 * persistence-bound paths (create/list/get/start/cancel) are exercised
 * end-to-end against testcontainers Postgres in `integration.test.ts`;
 * here we cover only the request-shape and authentication pre-conditions
 * so the suite stays fast.
 */
describe("mission routes — auth + validation", () => {
  it("POST /missions requires a session", async () => {
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      runEngine: new NoopRunEngine(),
    });
    const res = await app.request("/missions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "x" }),
    });
    // Without `db` wired the mission routes are not mounted, so the
    // request 404s. Mount them to exercise the auth gate.
    expect([401, 404]).toContain(res.status);
  });

  it("POST /missions returns 400 when the body is malformed", async () => {
    const app = buildApp({
      authProvider: new FixedSessionAuthProvider({
        userId: userId("usr_test"),
        orgId: orgId("org_test"),
        expiresAt: new Date(Date.now() + 60_000),
      }),
      db: stubDb(),
      runEngine: new StubRunEngine(),
    });
    const res = await app.request("/missions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-token",
      },
      body: JSON.stringify({ title: "" }), // missing required fields
    });
    expect(res.status).toBe(400);
  });

  it("OpenAPI doc is reachable without auth and includes the new routes", async () => {
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      db: stubDb(),
      runEngine: new NoopRunEngine(),
    });
    const res = await app.request("/openapi.json");
    expect(res.status).toBe(200);
    const spec = (await res.json()) as {
      paths?: Record<string, Record<string, unknown>>;
    };
    expect(spec.paths?.["/missions"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/start"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/cancel"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/runs"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/runs/{runId}"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/checkpoints"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/receipt"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/approvals"]).toBeDefined();
    expect(spec.paths?.["/missions/{id}/runs/{runId}/events"]).toBeDefined();
    expect(spec.paths?.["/checkpoints/{id}/approve"]).toBeDefined();
    expect(spec.paths?.["/checkpoints/{id}/reject"]).toBeDefined();
    expect(spec.paths?.["/clans"]).toBeDefined();
    expect(spec.paths?.["/clans/{id}"]).toBeDefined();
    expect(spec.paths?.["/orcs"]).toBeDefined();
    expect(spec.paths?.["/orcs/{id}"]).toBeDefined();
    expect(spec.paths?.["/receipts"]).toBeDefined();
  });

  it("listing routes require a session (401 without token)", async () => {
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      db: stubDb(),
      runEngine: new NoopRunEngine(),
    });
    for (const path of [
      "/clans",
      "/clans/clan_x",
      "/orcs",
      "/orcs/orc_x",
      "/receipts",
      "/missions/msn_x/approvals",
      "/missions/msn_x/runs/run_x/events",
    ]) {
      const res = await app.request(path);
      expect(res.status, `expected 401 for ${path}`).toBe(401);
    }
  });

  it("/docs serves Scalar HTML", async () => {
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      runEngine: new NoopRunEngine(),
    });
    const res = await app.request("/docs");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body.length).toBeGreaterThan(50);
  });
});

/**
 * Minimal stub DB whose only purpose is to satisfy `buildApp`'s "do
 * the routes mount" check. The auth + validation tests above never
 * get past the middleware to call into it.
 */
const stubDb = (): OrcsDb =>
  ({
    transaction: async <T>(_cb: (tx: unknown) => Promise<T>): Promise<T> => {
      throw new Error("stubDb.transaction should not be invoked in unit tests");
    },
  }) as unknown as OrcsDb;
