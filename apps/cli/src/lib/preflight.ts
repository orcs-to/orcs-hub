import { execa } from "execa";
import { isDockerReachable } from "./docker-cli.js";
import { type Result, err, ok } from "./result.js";

export type PreflightOk = {
  readonly nodeVersion: string;
  readonly dockerReachable: true;
  readonly pnpmAvailable: boolean;
};

export type PreflightFailure =
  | { readonly kind: "node-too-old"; readonly found: string; readonly required: string }
  | { readonly kind: "docker-unreachable" }
  | { readonly kind: "pnpm-required-but-missing" };

export type PreflightInput = {
  /**
   * Whether pnpm is required (workspace-build path) or optional
   * (registry-pull path).
   */
  readonly requirePnpm: boolean;
  /**
   * Test seam — defaults to live `node`/`docker`/`pnpm` probes.
   */
  readonly probes?: PreflightProbes;
};

export type PreflightProbes = {
  readonly nodeVersion: () => string;
  readonly dockerReachable: () => Promise<boolean>;
  readonly pnpmAvailable: () => Promise<boolean>;
};

const REQUIRED_NODE_MAJOR = 22;

const defaultProbes: PreflightProbes = {
  nodeVersion: () => process.versions.node,
  dockerReachable: () => isDockerReachable(),
  pnpmAvailable: async () => {
    try {
      await execa("pnpm", ["--version"], { stdio: "ignore", timeout: 5_000 });
      return true;
    } catch {
      return false;
    }
  },
};

/**
 * Run the full preflight sequence and collect the first failure (if
 * any). Returns a Result so the caller can format failures uniformly
 * before exiting.
 */
export const runPreflight = async (
  input: PreflightInput,
): Promise<Result<PreflightOk, PreflightFailure>> => {
  const probes = input.probes ?? defaultProbes;

  const nodeVersion = probes.nodeVersion();
  const major = Number.parseInt(nodeVersion.split(".")[0] ?? "0", 10);
  if (Number.isNaN(major) || major < REQUIRED_NODE_MAJOR) {
    return err({
      kind: "node-too-old",
      found: nodeVersion,
      required: `>=${REQUIRED_NODE_MAJOR}`,
    });
  }

  const docker = await probes.dockerReachable();
  if (!docker) {
    return err({ kind: "docker-unreachable" });
  }

  const pnpm = await probes.pnpmAvailable();
  if (input.requirePnpm && !pnpm) {
    return err({ kind: "pnpm-required-but-missing" });
  }

  return ok({ nodeVersion, dockerReachable: true, pnpmAvailable: pnpm });
};

export const formatPreflightFailure = (failure: PreflightFailure): string => {
  switch (failure.kind) {
    case "node-too-old":
      return `Node ${failure.required} required, found ${failure.found}. Install Node 22+ from https://nodejs.org.`;
    case "docker-unreachable":
      return "Docker is not reachable. Start Docker Desktop (or your daemon) and try again.";
    case "pnpm-required-but-missing":
      return "pnpm is required for the workspace-build path. Install via `corepack enable && corepack prepare pnpm@9.15.0 --activate`.";
  }
};
