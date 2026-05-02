import { resolve } from "node:path";
import pc from "picocolors";
import { DEFAULT_COMPOSE_FILENAME } from "../lib/compose.js";
import { type ComposePsRow, composePs } from "../lib/docker-cli.js";
import { type Result, err, ok } from "../lib/result.js";

export type StatusOptions = {
  readonly file?: string;
  readonly cwd?: string;
};

export type StatusFailure = { readonly kind: "compose-ps"; readonly message: string };

export type StatusDeps = {
  readonly composePs: typeof composePs;
  readonly log: (line: string) => void;
};

export const runStatus = async (
  options: StatusOptions,
  deps: StatusDeps = defaultStatusDeps,
): Promise<Result<readonly ComposePsRow[], StatusFailure>> => {
  const cwd = options.cwd ?? process.cwd();
  const file = options.file ?? resolve(cwd, DEFAULT_COMPOSE_FILENAME);
  let rows: readonly ComposePsRow[];
  try {
    rows = await deps.composePs(file);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err({ kind: "compose-ps", message });
  }

  if (rows.length === 0) {
    deps.log("no orcs containers are running.");
    deps.log(`(checked ${file})`);
    return ok(rows);
  }

  const padService = Math.max(7, ...rows.map((r) => r.service.length));
  const padState = Math.max(5, ...rows.map((r) => r.state.length));
  const headerService = "SERVICE".padEnd(padService);
  const headerState = "STATE".padEnd(padState);
  deps.log(`${headerService}  ${headerState}  HEALTH`);
  for (const row of rows) {
    const health = row.health ?? "—";
    const colored = colorize(row);
    deps.log(
      `${colored.service.padEnd(padService)}  ${colored.state.padEnd(padState)}  ${colored.health}`,
    );
    void health;
  }
  return ok(rows);
};

const colorize = (row: ComposePsRow): { service: string; state: string; health: string } => {
  const healthStr = row.health ?? "—";
  const healthColored =
    row.health === "healthy"
      ? pc.green(healthStr)
      : row.health === "unhealthy"
        ? pc.red(healthStr)
        : healthStr;
  const stateColored =
    row.state === "running"
      ? pc.green(row.state)
      : row.state === "exited"
        ? pc.red(row.state)
        : pc.yellow(row.state);
  return { service: row.service, state: stateColored, health: healthColored };
};

export const formatStatusFailure = (failure: StatusFailure): string =>
  `docker compose ps failed: ${failure.message}`;

export const defaultStatusDeps: StatusDeps = {
  composePs,
  log: (line) => process.stdout.write(`${line}\n`),
};
