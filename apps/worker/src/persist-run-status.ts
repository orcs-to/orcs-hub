import type { OrgId } from "@orcs-to/core";
import { type OrcsDb, missionRuns, withTenant } from "@orcs-to/db";
import { and, eq } from "drizzle-orm";
import type { PersistRunStatusInput } from "./types.js";

/**
 * Idempotent writer for `mission_runs` lifecycle transitions. Every
 * write is performed inside `withTenant(orgId)` so RLS policies are
 * honored — the worker is just another tenant of Postgres.
 *
 * `queued` rows are upserted (insert-or-no-op on conflict on PK); every
 * other status is an UPDATE keyed by the run id within the org.
 */
export const persistRunStatus = async (db: OrcsDb, input: PersistRunStatusInput): Promise<void> => {
  const orgIdValue: OrgId = input.orgId;

  switch (input.status) {
    case "queued": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .insert(missionRuns)
          .values({
            id: input.missionRunId,
            orgId: input.orgId,
            missionId: input.missionId,
            attempt: input.attempt,
            status: "queued",
            startedAt: new Date(input.startedAt),
          })
          .onConflictDoNothing({ target: missionRuns.id });
      });
      return;
    }
    case "running": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .update(missionRuns)
          .set({
            status: "running",
            sandboxId: input.sandboxId,
            updatedAt: new Date(),
          })
          .where(and(eq(missionRuns.id, input.missionRunId), eq(missionRuns.orgId, input.orgId)));
      });
      return;
    }
    case "checkpointed": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .update(missionRuns)
          .set({
            status: "checkpointed",
            sandboxId: input.sandboxId,
            checkpointId: input.checkpointId,
            updatedAt: new Date(),
          })
          .where(and(eq(missionRuns.id, input.missionRunId), eq(missionRuns.orgId, input.orgId)));
      });
      return;
    }
    case "succeeded": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .update(missionRuns)
          .set({
            status: "succeeded",
            receiptId: input.receiptId,
            endedAt: new Date(input.endedAt),
            updatedAt: new Date(),
          })
          .where(and(eq(missionRuns.id, input.missionRunId), eq(missionRuns.orgId, input.orgId)));
      });
      return;
    }
    case "failed": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .update(missionRuns)
          .set({
            status: "failed",
            error: input.error,
            endedAt: new Date(input.endedAt),
            updatedAt: new Date(),
          })
          .where(and(eq(missionRuns.id, input.missionRunId), eq(missionRuns.orgId, input.orgId)));
      });
      return;
    }
    case "cancelled": {
      await withTenant(db, orgIdValue, async (tx) => {
        await tx
          .update(missionRuns)
          .set({
            status: "cancelled",
            cancelReason: input.reason,
            endedAt: new Date(input.endedAt),
            updatedAt: new Date(),
          })
          .where(and(eq(missionRuns.id, input.missionRunId), eq(missionRuns.orgId, input.orgId)));
      });
      return;
    }
  }
};
