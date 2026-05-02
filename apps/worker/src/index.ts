import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StdoutTelemetryProvider } from "@orcs-to/core";
import { createClient } from "@orcs-to/db";
import { NativeConnection, Worker } from "@temporalio/worker";
import { createActivities, defaultProviders } from "./activities.js";
import { ORCS_TASK_QUEUE } from "./types.js";

/**
 * Worker entry. Connects to a Temporal server (dev or Cloud) and
 * registers `missionWorkflow` + the activity bag. Configuration is
 * driven by environment variables so the same image runs in OSS,
 * Cloud, and CI without code changes.
 *
 * Env:
 *   ORCS_TEMPORAL_ADDRESS  — gRPC address of the Temporal frontend
 *   ORCS_TEMPORAL_NAMESPACE — Temporal namespace (defaults to `default`)
 *   ORCS_DATABASE_URL      — Postgres connection string
 *   ORCS_TASK_QUEUE        — Override the default task queue name
 */
const main = async (): Promise<void> => {
  const telemetry = new StdoutTelemetryProvider();
  const span = telemetry.startSpan({ name: "worker.boot" });

  const address = process.env["ORCS_TEMPORAL_ADDRESS"] ?? "127.0.0.1:7233";
  const namespace = process.env["ORCS_TEMPORAL_NAMESPACE"] ?? "default";
  const databaseUrl = process.env["ORCS_DATABASE_URL"];
  const taskQueue = process.env["ORCS_TASK_QUEUE"] ?? ORCS_TASK_QUEUE;

  if (!databaseUrl) {
    throw new Error("ORCS_DATABASE_URL is required to boot the orcs worker");
  }

  span.setAttr("temporal.address", address);
  span.setAttr("temporal.namespace", namespace);
  span.setAttr("worker.task_queue", taskQueue);

  const { db } = createClient({ url: databaseUrl });
  const providers = defaultProviders();
  const activities = createActivities({ db, ...providers });

  const connection = await NativeConnection.connect({ address });
  const here = dirname(fileURLToPath(import.meta.url));
  const worker = await Worker.create({
    connection,
    namespace,
    taskQueue,
    workflowsPath: resolve(here, "workflows.js"),
    activities,
  });

  span.end();
  console.info(`[worker] online — namespace=${namespace} taskQueue=${taskQueue}`);
  await worker.run();
};

main().catch((cause) => {
  console.error("[worker] failed to boot", cause);
  process.exitCode = 1;
});
