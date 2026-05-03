import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import pc from "picocolors";
import { bootstrapDefaultUser } from "../lib/bootstrap-user.js";
import { openInBrowser } from "../lib/browser.js";
import {
  type ComposeMode,
  DEFAULT_COMPOSE_FILENAME,
  buildOrcsCompose,
  serializeCompose,
} from "../lib/compose.js";
import { runDemoMission, shouldRunDemoMission } from "../lib/demo-mission.js";
import { dockerCompose } from "../lib/docker-cli.js";
import { formatPreflightFailure, runPreflight } from "../lib/preflight.js";
import { type Result, err, ok } from "../lib/result.js";
import { waitHealthy } from "../lib/wait-healthy.js";
import { isOrcsWorkspace } from "../lib/workspace.js";

export type SummonOptions = {
  readonly yes: boolean;
  readonly file?: string;
  readonly noBrowser: boolean;
  readonly cwd?: string;
  /**
   * Whether to dispatch a post-summon demo mission.
   * - `"yes"`  — explicit `--demo-mission` flag (run unconditionally;
   *              the helper itself prints a "set a key" hint when no
   *              agent key is present in the env).
   * - `"no"`   — explicit `--no-demo-mission` flag (skip).
   * - `"default"` — neither flag passed; auto-on when an agent key is
   *              present in the env, otherwise off.
   *
   * Defaults to `"default"` so the program test does not need to pass
   * the field for legacy invocations.
   */
  readonly demoMission?: "yes" | "no" | "default";
};

export type SummonFailure =
  | { readonly kind: "preflight"; readonly message: string }
  | { readonly kind: "compose-up"; readonly message: string }
  | { readonly kind: "wait-timeout"; readonly missing: readonly string[] }
  | { readonly kind: "service-exited"; readonly exited: readonly string[] }
  | { readonly kind: "migrate"; readonly message: string }
  | { readonly kind: "bootstrap"; readonly message: string };

export type SummonOk = {
  readonly composeFile: string;
  readonly mode: ComposeMode;
  readonly credentials: { readonly email: string; readonly password: string };
  readonly browser: "opened" | "skipped";
};

const REQUIRED_SERVICES = [
  "postgres",
  "temporal",
  "minio",
  "jaeger",
  "api",
  "worker",
  "web",
] as const;

/**
 * The whole `orcs summon` flow as a Result-returning function so it is
 * exercisable from tests with mock collaborators.
 */
export const runSummon = async (
  options: SummonOptions,
  deps: SummonDeps = defaultSummonDeps,
): Promise<Result<SummonOk, SummonFailure>> => {
  const cwd = options.cwd ?? process.cwd();
  const mode: ComposeMode = deps.isWorkspace(cwd) ? "workspace-build" : "registry-pull";

  deps.log(pc.cyan("orcs summon"));
  deps.log(`mode: ${mode === "workspace-build" ? "workspace build" : "registry pull"}`);

  const preflight = await deps.runPreflight({
    requirePnpm: mode === "workspace-build",
  });
  if (!preflight.ok) {
    return err({ kind: "preflight", message: formatPreflightFailure(preflight.error) });
  }

  const file = options.file ?? resolve(cwd, DEFAULT_COMPOSE_FILENAME);
  const yaml = serializeCompose(
    buildOrcsCompose({ mode, contextDir: cwd, env: deps.processEnv() }),
  );
  await deps.writeFile(file, yaml);
  deps.log(`compose file: ${file}`);

  if (mode === "workspace-build") {
    deps.log("building images (this may take a few minutes on first run)...");
    try {
      await deps.dockerCompose(["build"], { file, cwd });
    } catch (cause) {
      return err({ kind: "compose-up", message: causeMessage(cause) });
    }
  } else if (options.yes) {
    deps.log("pulling images...");
    try {
      await deps.dockerCompose(["pull"], { file, cwd });
    } catch (cause) {
      return err({ kind: "compose-up", message: causeMessage(cause) });
    }
  }

  deps.log("starting stack...");
  try {
    await deps.dockerCompose(["up", "-d"], { file, cwd });
  } catch (cause) {
    return err({ kind: "compose-up", message: causeMessage(cause) });
  }

  deps.log("waiting for services to become healthy...");
  const waitResult = await deps.waitHealthy({
    file,
    services: [...REQUIRED_SERVICES],
  });
  if (waitResult.status === "timeout") {
    return err({ kind: "wait-timeout", missing: waitResult.missing });
  }
  if (waitResult.status === "exited") {
    return err({ kind: "service-exited", exited: waitResult.exited });
  }

  deps.log("running database migrations...");
  try {
    await deps.runMigrations({ cwd, mode });
  } catch (cause) {
    return err({ kind: "migrate", message: causeMessage(cause) });
  }

  deps.log("provisioning default user...");
  const bootstrap = await deps.bootstrapUser({
    apiBaseUrl: "http://localhost:3001",
    email: "demo@orcs.to",
    name: "demo",
  });
  if (!bootstrap.ok) {
    return err({ kind: "bootstrap", message: JSON.stringify(bootstrap.error) });
  }

  const browser = options.noBrowser ? "skipped" : await deps.openInBrowser("http://localhost:3000");

  deps.log("");
  deps.log(pc.green("orcs is up:"));
  deps.log("  web:      http://localhost:3000");
  deps.log("  api:      http://localhost:3001");
  deps.log("  temporal: http://localhost:8233");
  deps.log("  jaeger:   http://localhost:16686");
  deps.log("  minio:    http://localhost:9001");
  deps.log("");
  deps.log(`login as ${pc.bold(bootstrap.value.email)}`);
  if (bootstrap.value.alreadyExisted) {
    deps.log("  (existing user — use the password from your previous run)");
  } else {
    deps.log(`  password: ${pc.bold(bootstrap.value.password)}`);
    deps.log("  store this somewhere safe; it will not be shown again");
  }

  // Optional post-summon demo mission. Either explicit (--demo-mission)
  // or auto-on when an agent key is in the env. The demo never affects
  // the summon exit code — the stack is up either way.
  const env = deps.processEnv();
  const demoChoice = options.demoMission ?? "default";
  const wantsDemo = shouldRunDemoMission({
    flag: demoChoice === "yes" ? true : demoChoice === "no" ? false : undefined,
    noFlag: demoChoice === "no",
    env,
  });
  if (wantsDemo) {
    await deps.runDemoMission({
      apiBaseUrl: "http://localhost:3001",
      webBaseUrl: "http://localhost:3000",
      credentials: { email: bootstrap.value.email, password: bootstrap.value.password },
      env,
      log: deps.log,
    });
  }

  return ok({
    composeFile: file,
    mode,
    credentials: { email: bootstrap.value.email, password: bootstrap.value.password },
    browser,
  });
};

export const formatSummonFailure = (failure: SummonFailure): string => {
  switch (failure.kind) {
    case "preflight":
      return failure.message;
    case "compose-up":
      return `docker compose failed: ${failure.message}`;
    case "wait-timeout":
      return `services did not become healthy in time: ${failure.missing.join(", ")}`;
    case "service-exited":
      return `services exited unexpectedly: ${failure.exited.join(", ")}. Run \`orcs status\` for details.`;
    case "migrate":
      return `database migration failed: ${failure.message}`;
    case "bootstrap":
      return `default user provisioning failed: ${failure.message}`;
  }
};

const causeMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

export type SummonDeps = {
  readonly isWorkspace: typeof isOrcsWorkspace;
  readonly runPreflight: typeof runPreflight;
  readonly writeFile: (path: string, content: string) => Promise<void>;
  readonly dockerCompose: typeof dockerCompose;
  readonly waitHealthy: typeof waitHealthy;
  readonly runMigrations: (input: { cwd: string; mode: ComposeMode }) => Promise<void>;
  readonly bootstrapUser: typeof bootstrapDefaultUser;
  readonly openInBrowser: (url: string) => Promise<"opened" | "skipped">;
  readonly log: (line: string) => void;
  /**
   * Snapshot of the host environment used for agent-runtime detection
   * and forwarded into the compose generator. Injected so tests can run
   * deterministically without leaning on the real `process.env`.
   */
  readonly processEnv: () => Readonly<Record<string, string | undefined>>;
  /**
   * Post-summon demo mission helper. Defaults to {@link runDemoMission};
   * tests inject a mock to assert it is called with the right inputs.
   */
  readonly runDemoMission: typeof runDemoMission;
};

const runMigrationsDefault = async (input: {
  cwd: string;
  mode: ComposeMode;
}): Promise<void> => {
  // We deliberately exec the migrate runner inside the api container so
  // OSS users do not need pnpm or the workspace on disk to migrate. The
  // api image bundles `node_modules` for `@orcs-to/db`.
  //
  // `packages/db/src/migrate.ts` reads `DATABASE_URL` while the api
  // container is configured with `ORCS_DATABASE_URL` (the wider env
  // contract). Forward the value via `-e` so the migrate script sees it
  // without us having to touch `packages/db`.
  await dockerCompose(
    [
      "exec",
      "-T",
      "-e",
      "DATABASE_URL=postgres://orcs:orcs@postgres:5432/orcs",
      "api",
      "node",
      "node_modules/@orcs-to/db/dist/migrate.js",
    ],
    { cwd: input.cwd },
  );
};

export const defaultSummonDeps: SummonDeps = {
  isWorkspace: isOrcsWorkspace,
  runPreflight,
  writeFile: (path, content) => writeFile(path, content, "utf8"),
  dockerCompose,
  waitHealthy,
  runMigrations: runMigrationsDefault,
  bootstrapUser: bootstrapDefaultUser,
  openInBrowser,
  log: (line) => process.stdout.write(`${line}\n`),
  processEnv: () => process.env,
  runDemoMission,
};
