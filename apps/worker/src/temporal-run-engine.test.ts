import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runRunEngineContract } from "@orcs-to/core";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Activities, ActivityDeps } from "./activities.js";
import { createActivities } from "./activities.js";
import { TemporalRunEngine } from "./temporal-run-engine.js";
import { aMission } from "./test/fixtures.js";
import { ORCS_TASK_QUEUE } from "./types.js";

const skipIntegration = process.env["ORCS_SKIP_TEMPORAL_INTEGRATION"] === "1";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * In-memory fake of the small db surface persistRunStatus uses. The
 * full RLS-enforcing client is exercised by the integration test —
 * this contract test only cares that activities succeed.
 */
const createFakeActivities = (): Activities => {
  const calls: unknown[] = [];
  const fakeDb = {
    transaction: async <T>(
      cb: (tx: {
        execute: (..._args: unknown[]) => Promise<void>;
        insert: () => unknown;
        update: () => unknown;
      }) => Promise<T>,
    ): Promise<T> => {
      const tx = {
        execute: async () => {},
        insert: () => ({
          values: () => ({ onConflictDoNothing: async () => undefined }),
        }),
        update: () => ({
          set: () => ({ where: async () => undefined }),
        }),
      };
      return cb(tx as unknown as Parameters<typeof cb>[0]);
    },
  };
  // The real activities expect an `OrcsDb` here; we cast at the boundary
  // since Drizzle's surface is large and mocking it fully has no value
  // for a contract test.
  return createActivities({
    db: fakeDb as unknown as ActivityDeps["db"],
    sandbox: {
      async create() {
        calls.push("create");
        throw new Error("not used in contract test");
      },
    } as unknown as ActivityDeps["sandbox"],
    agent: {} as unknown as ActivityDeps["agent"],
  });
};

describe.skipIf(skipIntegration)("TemporalRunEngine", () => {
  let env: TestWorkflowEnvironment;
  let worker: Worker;
  let workerRun: Promise<void>;

  beforeAll(async () => {
    env = await TestWorkflowEnvironment.createLocal();
    worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue: ORCS_TASK_QUEUE,
      workflowsPath: resolve(here, "workflows.ts"),
      activities: createFakeActivities(),
    });
    workerRun = worker.run();
  }, 120_000);

  afterAll(async () => {
    worker?.shutdown();
    await workerRun?.catch(() => undefined);
    await env?.teardown();
  }, 30_000);

  // The contract test starts new factories per test; we share one client
  // and the worker stays running for all of them.
  runRunEngineContract(() => new TemporalRunEngine({ client: env.client, pollIntervalMs: 25 }));

  it("start + observe yields a started event", async () => {
    const engine = new TemporalRunEngine({ client: env.client, pollIntervalMs: 25 });
    const result = await engine.start({ mission: aMission({ approvalKind: "auto" }) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ac = new AbortController();
    const events: string[] = [];
    setTimeout(() => ac.abort(), 5_000);
    for await (const ev of engine.observe({ missionRunId: result.value, signal: ac.signal })) {
      events.push(ev.kind);
      if (ev.kind === "completed" || ev.kind === "failed" || ev.kind === "cancelled") break;
    }
    expect(events.length).toBeGreaterThan(0);
  });
});
