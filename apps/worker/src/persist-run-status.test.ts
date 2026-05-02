import { missionId, missionRunId, orgId, sandboxId } from "@orcs-to/core";
import { describe, expect, it, vi } from "vitest";
import { persistRunStatus } from "./persist-run-status.js";

const buildFakeDb = () => {
  const insertCalls: unknown[] = [];
  const updateCalls: unknown[] = [];
  const setConfigCalls: unknown[] = [];

  const tx = {
    execute: vi.fn(async (..._args: unknown[]) => {
      setConfigCalls.push(_args);
    }),
    insert: vi.fn(() => ({
      values: vi.fn((v: unknown) => {
        insertCalls.push(v);
        return {
          onConflictDoNothing: vi.fn(async () => undefined),
        };
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((v: unknown) => {
        updateCalls.push(v);
        return {
          where: vi.fn(async () => undefined),
        };
      }),
    })),
  };
  const db = {
    transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  return { db, insertCalls, updateCalls, setConfigCalls };
};

describe("persistRunStatus", () => {
  const ids = {
    runId: missionRunId("run_t1"),
    orgId: orgId("org_t1"),
    missionId: missionId("msn_t1"),
    sandboxId: sandboxId("sbx_t1"),
  };

  it("inserts a queued row with onConflictDoNothing", async () => {
    const { db, insertCalls } = buildFakeDb();
    await persistRunStatus(db as unknown as Parameters<typeof persistRunStatus>[0], {
      status: "queued",
      missionRunId: ids.runId,
      orgId: ids.orgId,
      missionId: ids.missionId,
      attempt: 1,
      startedAt: new Date(0).toISOString(),
    });
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]).toMatchObject({
      id: ids.runId,
      orgId: ids.orgId,
      missionId: ids.missionId,
      attempt: 1,
      status: "queued",
    });
  });

  it("updates to running with sandboxId", async () => {
    const { db, updateCalls } = buildFakeDb();
    await persistRunStatus(db as unknown as Parameters<typeof persistRunStatus>[0], {
      status: "running",
      missionRunId: ids.runId,
      orgId: ids.orgId,
      sandboxId: ids.sandboxId,
    });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toMatchObject({ status: "running", sandboxId: ids.sandboxId });
  });

  it("updates to cancelled with reason and endedAt", async () => {
    const { db, updateCalls } = buildFakeDb();
    await persistRunStatus(db as unknown as Parameters<typeof persistRunStatus>[0], {
      status: "cancelled",
      missionRunId: ids.runId,
      orgId: ids.orgId,
      reason: "user request",
      endedAt: new Date(1000).toISOString(),
    });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toMatchObject({ status: "cancelled", cancelReason: "user request" });
  });

  it("updates to failed with error report", async () => {
    const { db, updateCalls } = buildFakeDb();
    await persistRunStatus(db as unknown as Parameters<typeof persistRunStatus>[0], {
      status: "failed",
      missionRunId: ids.runId,
      orgId: ids.orgId,
      error: { code: "boom", message: "kaboom" },
      endedAt: new Date(2000).toISOString(),
    });
    expect(updateCalls[0]).toMatchObject({
      status: "failed",
      error: { code: "boom", message: "kaboom" },
    });
  });

  it("sets orcs.org_id via set_config inside the transaction", async () => {
    const { db, setConfigCalls } = buildFakeDb();
    await persistRunStatus(db as unknown as Parameters<typeof persistRunStatus>[0], {
      status: "queued",
      missionRunId: ids.runId,
      orgId: ids.orgId,
      missionId: ids.missionId,
      attempt: 1,
      startedAt: new Date(0).toISOString(),
    });
    expect(setConfigCalls).toHaveLength(1);
  });
});
