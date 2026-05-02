import { resolve } from "node:path";
import pc from "picocolors";
import { DEFAULT_COMPOSE_FILENAME } from "../lib/compose.js";
import { dockerCompose } from "../lib/docker-cli.js";
import { type Result, err, ok } from "../lib/result.js";

export type DownOptions = {
  readonly file?: string;
  readonly volumes: boolean;
  readonly cwd?: string;
};

export type DownFailure = { readonly kind: "compose-down"; readonly message: string };

export type DownDeps = {
  readonly dockerCompose: typeof dockerCompose;
  readonly log: (line: string) => void;
};

export const runDown = async (
  options: DownOptions,
  deps: DownDeps = defaultDownDeps,
): Promise<Result<void, DownFailure>> => {
  const cwd = options.cwd ?? process.cwd();
  const file = options.file ?? resolve(cwd, DEFAULT_COMPOSE_FILENAME);
  const args = options.volumes ? ["down", "--volumes"] : ["down"];

  deps.log(
    options.volumes
      ? pc.yellow("orcs down (also removing volumes — data will be lost)")
      : pc.cyan("orcs down"),
  );

  try {
    await deps.dockerCompose(args, { file, cwd });
    return ok(undefined);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return err({ kind: "compose-down", message });
  }
};

export const formatDownFailure = (failure: DownFailure): string =>
  `docker compose down failed: ${failure.message}`;

export const defaultDownDeps: DownDeps = {
  dockerCompose,
  log: (line) => process.stdout.write(`${line}\n`),
};
