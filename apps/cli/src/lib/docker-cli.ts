import { type Options as ExecaOptions, type Result as ExecaResult, execa } from "execa";

export type DockerComposeOptions = {
  readonly file?: string;
  readonly cwd?: string;
  readonly stdio?: ExecaOptions["stdio"];
  readonly env?: NodeJS.ProcessEnv;
};

/**
 * Run a `docker compose` command. The wrapper is intentionally thin so
 * that the higher-level command modules stay testable — they can stub
 * `dockerCompose` and assert on the invocation list.
 */
export const dockerCompose = async (
  args: readonly string[],
  options: DockerComposeOptions = {},
): Promise<ExecaResult> => {
  const file = options.file ? ["-f", options.file] : [];
  const baseOptions: ExecaOptions = {
    stdio: options.stdio ?? "inherit",
    env: { ...process.env, ...(options.env ?? {}) },
  };
  const execaOptions: ExecaOptions =
    options.cwd !== undefined ? { ...baseOptions, cwd: options.cwd } : baseOptions;
  return execa("docker", ["compose", ...file, ...args], execaOptions);
};

/**
 * Probe whether the local Docker daemon is reachable. Used by preflight
 * before any compose command is attempted.
 */
export const isDockerReachable = async (): Promise<boolean> => {
  try {
    await execa("docker", ["info", "--format", "{{.ServerVersion}}"], {
      stdio: "ignore",
      timeout: 5_000,
    });
    return true;
  } catch {
    return false;
  }
};

export type ComposePsRow = {
  readonly service: string;
  readonly state: string;
  readonly health: string | null;
};

type RawPsRow = {
  readonly Service?: string;
  readonly State?: string;
  readonly Health?: string;
};

/**
 * `docker compose ps --format json` output is one JSON document per
 * line on modern compose; older versions emit a single array. We parse
 * both shapes defensively so `orcs status` works against either.
 */
export const composePs = async (file: string): Promise<readonly ComposePsRow[]> => {
  const result = await execa("docker", ["compose", "-f", file, "ps", "--format", "json"], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  return parseComposePs(result.stdout);
};

export const parseComposePs = (stdout: string): readonly ComposePsRow[] => {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const rows: RawPsRow[] = trimmed.startsWith("[")
    ? (JSON.parse(trimmed) as RawPsRow[])
    : trimmed
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as RawPsRow);
  return rows.map((row) => ({
    service: row.Service ?? "?",
    state: row.State ?? "unknown",
    health: row.Health && row.Health.length > 0 ? row.Health : null,
  }));
};
