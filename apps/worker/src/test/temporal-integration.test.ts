import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client, Connection } from "@temporalio/client";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ActivityDeps, createActivities } from "../activities.js";
import { TemporalRunEngine } from "../temporal-run-engine.js";
import { ORCS_TASK_QUEUE } from "../types.js";
import { aMission } from "./fixtures.js";

const skip =
  process.env["ORCS_SKIP_TEMPORAL_INTEGRATION"] === "1" ||
  !process.env["ORCS_TEMPORAL_INTEGRATION"];

const here = dirname(fileURLToPath(import.meta.url));

/** Hand-rolled in-memory db so we don't need Postgres for this integration. */
const inMemoryDb = (): ActivityDeps["db"] => {
  return {
    transaction: async <T>(
      cb: (tx: {
        execute: () => Promise<void>;
        insert: () => unknown;
        update: () => unknown;
      }) => Promise<T>,
    ): Promise<T> => {
      const tx = {
        execute: async () => undefined,
        insert: () => ({
          values: () => ({ onConflictDoNothing: async () => undefined }),
        }),
        update: () => ({
          set: () => ({ where: async () => undefined }),
        }),
      };
      return cb(tx as unknown as Parameters<typeof cb>[0]);
    },
  } as unknown as ActivityDeps["db"];
};

describe.skipIf(skip)("Temporal end-to-end (Compose-managed dev server)", () => {
  const address = process.env["ORCS_TEMPORAL_ADDRESS"] ?? "127.0.0.1:7233";
  let connection: Connection;
  let client: Client;
  let worker: Worker;
  let workerRun: Promise<void>;

  beforeAll(async () => {
    connection = await Connection.connect({ address });
    client = new Client({ connection });

    const activities = createActivities({
      db: inMemoryDb(),
      sandbox: {} as ActivityDeps["sandbox"],
      agent: {} as ActivityDeps["agent"],
    });
    worker = await Worker.create({
      taskQueue: ORCS_TASK_QUEUE,
      workflowsPath: resolve(here, "..", "workflows.ts"),
      activities,
      connection: await import("@temporalio/worker").then((m) =>
        m.NativeConnection.connect({ address }),
      ),
    });
    workerRun = worker.run();
  }, 120_000);

  afterAll(async () => {
    worker?.shutdown();
    await workerRun?.catch(() => undefined);
    await connection?.close();
  }, 30_000);

  it("checkpoints, accepts approval signal, and completes with a receipt id", async () => {
    const engine = new TemporalRunEngine({ client, pollIntervalMs: 100 });
    const start = await engine.start({ mission: aMission({ approvalKind: "manual" }) });
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    const runId = start.value;

    // Wait for the workflow to reach the checkpoint.
    const events: string[] = [];
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 30_000);
    const observer = (async () => {
      for await (const ev of engine.observe({ missionRunId: runId, signal: ac.signal })) {
        events.push(ev.kind);
        if (ev.kind === "checkpoint") {
          // Resume the workflow.
          const resumed = await engine.resume({ missionRunId: runId });
          expect(resumed.ok).toBe(true);
        }
        if (ev.kind === "completed" || ev.kind === "failed" || ev.kind === "cancelled") break;
      }
    })();

    await observer;
    expect(events).toContain("started");
    expect(events).toContain("completed");
  });
});
