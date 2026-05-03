import type { GitHubAdapter } from "@orcs-to/adapter-github";
import {
  type AgentAdapter,
  type SandboxProvider,
  type StorageProvider,
  type TelemetryProvider,
  checkpointId,
  receiptId,
  sandboxId,
} from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import {
  type CloseGithubLoopInput,
  type CloseGithubLoopOutput,
  closeGithubLoop,
} from "./close-github-loop.js";
import { persistRunStatus } from "./persist-run-status.js";
import { resolveProvidersFromEnv } from "./providers-from-env.js";
import type {
  AllocateSandboxInput,
  AllocateSandboxOutput,
  DispatchAgentInput,
  DispatchAgentOutput,
  EnforceBudgetInput,
  PersistRunStatusInput,
  ProduceReceiptInput,
  ProduceReceiptOutput,
  RecordCheckpointInput,
  RecordCheckpointOutput,
} from "./types.js";

/**
 * Collaborators wired into the activities at worker boot. Production
 * deployments swap the no-op providers for real adapters; tests inject
 * fakes here without touching the workflow.
 */
export type ActivityDeps = {
  readonly db: OrcsDb;
  readonly sandbox: SandboxProvider;
  readonly agent: AgentAdapter;
  /**
   * Optional — when absent, `closeGithubLoop` skips with reason
   * `no-adapter` so workers booted without GitHub credentials remain
   * functional for non-GitHub-originated missions.
   */
  readonly github?: GitHubAdapter;
};

/**
 * The exact shape the workflow `proxyActivities` against. Keeping this
 * as a single object lets the workflow declare a single typed proxy.
 */
export type Activities = {
  allocateSandbox(input: AllocateSandboxInput): Promise<AllocateSandboxOutput>;
  dispatchAgent(input: DispatchAgentInput): Promise<DispatchAgentOutput>;
  enforceBudget(input: EnforceBudgetInput): Promise<void>;
  recordCheckpoint(input: RecordCheckpointInput): Promise<RecordCheckpointOutput>;
  produceReceipt(input: ProduceReceiptInput): Promise<ProduceReceiptOutput>;
  persistRunStatus(input: PersistRunStatusInput): Promise<void>;
  closeGithubLoop(input: CloseGithubLoopInput): Promise<CloseGithubLoopOutput>;
};

/**
 * Build the activity bag the worker registers. Side-effecting work lives
 * here; the workflow itself is pure orchestration.
 *
 * TODO(docker-sandbox_20260502): replace the `NoopSandboxProvider`
 * default with `DockerSandboxProvider`.
 * TODO(agent-adapter track): replace the `NoopAgentAdapter` default with
 * a real `ClaudeCodeAdapter` / `CodexAdapter` / etc.
 */
export const createActivities = (deps: ActivityDeps): Activities => {
  return {
    allocateSandbox: async (input) => {
      // The real `SandboxProvider.create(...)` call lands once the
      // docker-sandbox track ships; the no-op returns a deterministic
      // synthetic id which is enough for end-to-end lifecycle tests.
      void input;
      void deps.sandbox;
      return { sandboxId: sandboxId(`sbx-${input.missionRunId}`) };
    },

    dispatchAgent: async (input) => {
      // TODO(agent-adapter track): replace with a real
      // `agent.dispatch({ ... })` AsyncIterable consumption loop that
      // emits a plan + tool calls. For now we synthesize a plan so the
      // workflow lifecycle round-trips end-to-end.
      void deps.agent;
      return {
        plan: [
          `Inspect mission ${input.missionId}`,
          `Allocate work in sandbox ${input.sandboxId}`,
          "Synthesize answer",
        ],
        summary: `noop dispatch for run ${input.missionRunId}`,
      };
    },

    enforceBudget: async (input) => {
      // TODO(billing track): wire `BillingProvider.enforceBudget(...)`
      // here so the workflow can fail fast on exceeded budgets.
      void input;
    },

    recordCheckpoint: async (input) => {
      return { checkpointId: checkpointId(`chk-${input.missionRunId}`) };
    },

    produceReceipt: async (input) => {
      // TODO(receipt-generation track): persist a real `Receipt` row
      // assembled from the workflow's accumulated actions + costs.
      return { receiptId: receiptId(`rct-${input.missionRunId}`) };
    },

    persistRunStatus: async (input) => {
      await persistRunStatus(deps.db, input);
    },

    closeGithubLoop: async (input) => {
      return closeGithubLoop(
        { db: deps.db, ...(deps.github ? { github: deps.github } : {}) },
        input,
      );
    },
  };
};

/**
 * Default in-process collaborators. Resolved from env vars by
 * `resolveProvidersFromEnv`:
 *
 *   `ORCS_AGENT_RUNTIME` = `noop` | `claude-code` | `openrouter`
 *   `ORCS_STORAGE`       = `memory` | `minio`
 *   `ORCS_TELEMETRY`     = `stdout` | `otel`
 *
 * Defaults preserve the wave-1 noop behavior so a worker booted with no
 * env vars keeps walking missions through with the same canned shape
 * the smoke tests assert. Real adapters lazy-import their underlying
 * SDKs only when their selector wins, so the worker boots even when
 * the optional adapter packages are absent.
 *
 * `db` is required because `MinioStorageProvider` persists artifact
 * metadata via Drizzle — there is no sensible "no-op DB" stub.
 */
export const defaultProviders = async (
  db: OrcsDb,
): Promise<{
  readonly sandbox: SandboxProvider;
  readonly agent: AgentAdapter;
  readonly storage: StorageProvider;
  readonly telemetry: TelemetryProvider;
}> => {
  const resolved = await resolveProvidersFromEnv(process.env, { db });
  return resolved;
};
