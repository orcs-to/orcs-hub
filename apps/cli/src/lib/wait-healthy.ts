import { setTimeout as delay } from "node:timers/promises";
import { type ComposePsRow, composePs } from "./docker-cli.js";

export type WaitHealthyInput = {
  readonly file: string;
  readonly services: readonly string[];
  readonly timeoutMs?: number;
  readonly intervalMs?: number;
  /**
   * Test seam — defaults to live `composePs`.
   */
  readonly probe?: (file: string) => Promise<readonly ComposePsRow[]>;
};

export type WaitHealthyResult =
  | { readonly status: "healthy"; readonly rows: readonly ComposePsRow[] }
  | { readonly status: "timeout"; readonly missing: readonly string[] }
  | { readonly status: "exited"; readonly exited: readonly string[] };

const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_INTERVAL_MS = 2_000;

/**
 * Poll `docker compose ps` until every named service reports a healthy
 * (or running, when no healthcheck is defined) state, or the timeout
 * elapses. Bail early if any service has exited.
 */
export const waitHealthy = async (input: WaitHealthyInput): Promise<WaitHealthyResult> => {
  const probe = input.probe ?? composePs;
  const deadline = Date.now() + (input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const interval = input.intervalMs ?? DEFAULT_INTERVAL_MS;
  let lastRows: readonly ComposePsRow[] = [];

  while (Date.now() < deadline) {
    const rows = await probe(input.file);
    lastRows = rows;
    const exited = rows
      .filter((r) => input.services.includes(r.service) && r.state === "exited")
      .map((r) => r.service);
    if (exited.length > 0) {
      return { status: "exited", exited };
    }
    const missing = input.services.filter((name) => {
      const row = rows.find((r) => r.service === name);
      if (!row) {
        return true;
      }
      if (row.health === null) {
        return row.state !== "running";
      }
      return row.health !== "healthy";
    });
    if (missing.length === 0) {
      return { status: "healthy", rows };
    }
    await delay(interval);
  }

  const missing = input.services.filter((name) => {
    const row = lastRows.find((r) => r.service === name);
    return !row || (row.health !== null && row.health !== "healthy");
  });
  return { status: "timeout", missing };
};
