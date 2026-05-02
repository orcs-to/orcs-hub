import type { AuthProvider, RunEngine } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";

/**
 * Dependencies the route builders need at construction time.
 *
 * The API does not own its adapters — the deploy entry (apps/api/src/index.ts)
 * wires `BetterAuthProvider`, the production Drizzle client, and a
 * `TemporalRunEngine`. Tests inject stubs that satisfy the same
 * interfaces.
 */
export type ApiDeps = {
  readonly authProvider: AuthProvider;
  readonly db: OrcsDb;
  readonly runEngine: RunEngine;
};
