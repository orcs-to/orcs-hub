import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Detect whether the current working directory is inside the orcs-hub
 * workspace. We treat the presence of both `pnpm-workspace.yaml` and a
 * `conductor/` directory as the unique signature — combined they are
 * unlikely to appear outside this repo.
 */
export const isOrcsWorkspace = (cwd: string = process.cwd()): boolean => {
  return existsSync(join(cwd, "pnpm-workspace.yaml")) && existsSync(join(cwd, "conductor"));
};
