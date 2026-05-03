import { setTimeout as delay } from "node:timers/promises";
import pc from "picocolors";
import {
  type ApiClient,
  type ApiError,
  type CreateMissionInput,
  type MissionResponse,
  createApiClient,
} from "./api-client.js";
import { type Result, ok } from "./result.js";

/**
 * The post-summon "first mission" demo. After `summon` brings the stack
 * up we optionally sign in as the bootstrapped user, dispatch a tiny
 * canned mission, poll until terminal, and print the receipt — so a
 * fresh user sees the end-to-end mission lifecycle without writing any
 * code.
 *
 * The helper is opt-in: either via `--demo-mission` or auto-on when an
 * agent API key (`OPENROUTER_API_KEY` / `ANTHROPIC_API_KEY`) is present
 * in the host env. Without a key the worker is in `noop` mode and we
 * print a clear hint instead of dispatching a doomed mission.
 */

export type DemoMissionInput = {
  readonly apiBaseUrl: string;
  readonly webBaseUrl: string;
  readonly credentials: { readonly email: string; readonly password: string };
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly log: (line: string) => void;
  /**
   * Test seam — defaults to {@link createApiClient}. Tests pass a
   * pre-built `ApiClient` to avoid constructing a real fetch wrapper.
   */
  readonly client?: ApiClient;
  /**
   * Test seam for polling timing. Defaults match the spec (2s × 30
   * = 60s total).
   */
  readonly pollIntervalMs?: number;
  readonly pollMaxAttempts?: number;
  /**
   * Test seam — defaults to `setTimeout`-based delay. Tests inject a
   * no-op so the polling loop runs synchronously.
   */
  readonly sleep?: (ms: number) => Promise<void>;
};

export type DemoMissionResult =
  | { readonly kind: "skipped-no-key" }
  | {
      readonly kind: "succeeded";
      readonly missionId: string;
      readonly finalAnswer: string;
      readonly totalUsd: number;
    }
  | {
      readonly kind: "failed";
      readonly missionId: string;
      readonly status: "failed" | "cancelled";
    }
  | { readonly kind: "timed-out"; readonly missionId: string; readonly lastStatus: string }
  | { readonly kind: "api-error"; readonly stage: string; readonly error: ApiError };

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_POLL_MAX_ATTEMPTS = 30;

const TERMINAL_STATES = new Set<MissionResponse["status"]>(["succeeded", "failed", "cancelled"]);

const HELLO_ORCS: CreateMissionInput = {
  title: "Hello, orcs",
  objective: "Echo a one-line greeting and stop.",
  context: "",
  constraints: ["Stop after one assistant message."],
  definitionOfDone: ["A greeting was emitted."],
  riskLevel: "low",
  budget: {
    maxSpendUsd: 0,
    maxSandboxSeconds: 30,
    maxToolCalls: 0,
    maxWallClockSeconds: 60,
  },
  approvalPolicy: { kind: "auto" },
};

/**
 * `OPENROUTER_API_KEY` wins over `ANTHROPIC_API_KEY` so the runtime
 * matches the worker's precedence; empty strings are treated as unset.
 */
export const detectAgentKey = (
  env: Readonly<Record<string, string | undefined>>,
): "openrouter" | "anthropic" | null => {
  if (env["OPENROUTER_API_KEY"] && env["OPENROUTER_API_KEY"].length > 0) {
    return "openrouter";
  }
  if (env["ANTHROPIC_API_KEY"] && env["ANTHROPIC_API_KEY"].length > 0) {
    return "anthropic";
  }
  return null;
};

/**
 * Decide whether the demo mission should run.
 *
 * Precedence:
 *   1. `--no-demo-mission` always wins (returns `false`).
 *   2. `--demo-mission` flag forces the demo even without a key (we
 *      will then skip with a hint inside `runDemoMission`).
 *   3. Otherwise auto-on when an agent key is present.
 */
export const shouldRunDemoMission = (input: {
  readonly flag: boolean | undefined;
  readonly noFlag: boolean;
  readonly env: Readonly<Record<string, string | undefined>>;
}): boolean => {
  if (input.noFlag) return false;
  if (input.flag === true) return true;
  return detectAgentKey(input.env) !== null;
};

const apiErr = (stage: string, error: ApiError): DemoMissionResult => ({
  kind: "api-error",
  stage,
  error,
});

/**
 * Orchestrate the post-summon demo mission. Returns a structured Result
 * (no throws) so the caller can decide whether the failure should
 * affect the overall summon exit code (today: it does not — the stack
 * is up either way).
 */
export const runDemoMission = async (
  input: DemoMissionInput,
): Promise<Result<DemoMissionResult, never>> => {
  const log = input.log;
  const env = input.env;

  // No agent key → skip the demo with a clear hint. We surface this
  // even when the user explicitly passed `--demo-mission` because
  // dispatching against a `noop` worker would just spin until the
  // timeout.
  if (detectAgentKey(env) === null) {
    log("");
    log(pc.yellow("demo mission: skipped — no agent api key in environment."));
    log(
      "  set OPENROUTER_API_KEY or ANTHROPIC_API_KEY in your environment to actually run missions.",
    );
    return ok({ kind: "skipped-no-key" });
  }

  const client = input.client ?? createApiClient({ baseUrl: input.apiBaseUrl });

  log("");
  log(pc.cyan("demo mission: dispatching `Hello, orcs`..."));

  const signIn = await client.signIn({
    email: input.credentials.email,
    password: input.credentials.password,
  });
  if (!signIn.ok) {
    log(pc.red(`demo mission: sign-in failed (${describeError(signIn.error)})`));
    return ok(apiErr("sign-in", signIn.error));
  }

  const created = await client.createMission(HELLO_ORCS);
  if (!created.ok) {
    log(pc.red(`demo mission: create failed (${describeError(created.error)})`));
    return ok(apiErr("create-mission", created.error));
  }
  const missionId = created.value.id;
  log(`  mission id: ${pc.bold(missionId)}`);

  const started = await client.startMission(missionId);
  if (!started.ok) {
    log(pc.red(`demo mission: start failed (${describeError(started.error)})`));
    return ok(apiErr("start-mission", started.error));
  }
  log(`  status: ${pc.bold("draft")} → ${pc.bold("running")}`);

  const interval = input.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const maxAttempts = input.pollMaxAttempts ?? DEFAULT_POLL_MAX_ATTEMPTS;
  const sleep = input.sleep ?? ((ms) => delay(ms));

  let lastStatus: MissionResponse["status"] = "running";
  let finalStatus: MissionResponse["status"] | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await sleep(interval);
    const polled = await client.getMission(missionId);
    if (!polled.ok) {
      log(pc.red(`demo mission: poll failed (${describeError(polled.error)})`));
      return ok(apiErr("poll-mission", polled.error));
    }
    const status = polled.value.status;
    if (status !== lastStatus) {
      log(`  status: ${pc.bold(lastStatus)} → ${pc.bold(status)}`);
      lastStatus = status;
    }
    if (TERMINAL_STATES.has(status)) {
      finalStatus = status;
      break;
    }
  }

  log(`  view in web ui: ${pc.cyan(`${input.webBaseUrl}/missions/${missionId}`)}`);

  if (finalStatus === null) {
    log(
      pc.yellow(`demo mission: timed out after ${maxAttempts * interval}ms (last: ${lastStatus})`),
    );
    return ok({ kind: "timed-out", missionId, lastStatus });
  }

  if (finalStatus === "succeeded") {
    const receipt = await client.getReceipt(missionId);
    if (!receipt.ok) {
      log(
        pc.yellow(
          `demo mission: succeeded but receipt fetch failed (${describeError(receipt.error)})`,
        ),
      );
      return ok(apiErr("get-receipt", receipt.error));
    }
    log("");
    log(pc.green("demo mission: succeeded"));
    if (receipt.value.plan.length > 0) {
      log(`  plan: ${receipt.value.plan.join(" → ")}`);
    }
    log(`  final answer: ${receipt.value.finalAnswer}`);
    log(
      `  cost: $${receipt.value.costs.totalUsd.toFixed(4)} (${receipt.value.costs.tokensIn}+${receipt.value.costs.tokensOut} tokens)`,
    );
    return ok({
      kind: "succeeded",
      missionId,
      finalAnswer: receipt.value.finalAnswer,
      totalUsd: receipt.value.costs.totalUsd,
    });
  }

  // failed | cancelled (TERMINAL_STATES guarantees this when not "succeeded")
  const terminalStatus: "failed" | "cancelled" =
    finalStatus === "cancelled" ? "cancelled" : "failed";
  log(pc.red(`demo mission: ${terminalStatus}`));
  return ok({ kind: "failed", missionId, status: terminalStatus });
};

const describeError = (error: ApiError): string => {
  switch (error.kind) {
    case "http-error":
      return `HTTP ${error.status}: ${truncate(error.body, 200)}`;
    case "network-error":
      return `network: ${error.message}`;
    case "parse-error":
      return `parse: ${error.message}`;
    case "missing-cookie":
      return "no session cookie returned";
  }
};

const truncate = (s: string, max: number): string =>
  s.length <= max ? s : `${s.slice(0, max - 1)}…`;
