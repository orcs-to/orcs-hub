import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { isErr, missionRunId as toMissionRunId } from "@orcs-to/core";
import { withTenant } from "@orcs-to/db";
import { approvals, checkpoints } from "@orcs-to/db/schema";
import { and, eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import { type ApprovalRowLike, rowToApproval } from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import {
  ApprovalResponseSchema,
  CheckpointDecisionRequestSchema,
  ErrorResponseSchema,
  z,
} from "../schemas.js";

const newApprovalId = (): string =>
  `apv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const errorBody = (error: string, reason?: string) =>
  reason !== undefined ? { error, reason } : { error };

const idParam = z.object({ id: z.string().min(1) });

/**
 * Build the `/checkpoints` route group.
 *
 * `approve` writes an `approvals` row, transitions the checkpoint
 * outcome to `approved`, and signals the workflow via
 * `RunEngine.resume`. `reject` writes an `approvals` row with outcome
 * `rejected` and updates the checkpoint outcome but does not signal —
 * the operator owns the explicit `cancel` call if they want to stop
 * the run entirely.
 */
export const buildCheckpointRoutes = (deps: ApiDeps): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const approveDef = createRoute({
    method: "post",
    path: "/{id}/approve",
    tags: ["checkpoints"],
    summary: "Approve a pending checkpoint and resume the workflow.",
    request: {
      params: idParam,
      body: {
        content: { "application/json": { schema: CheckpointDecisionRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Approval recorded, run engine signalled.",
        content: { "application/json": { schema: ApprovalResponseSchema } },
      },
      404: {
        description: "Checkpoint not found in this org.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      409: {
        description: "Checkpoint is not pending.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      502: {
        description: "Run engine could not resume.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(approveDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const checkpointRow = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(checkpoints)
        .where(and(eq(checkpoints.id, id), eq(checkpoints.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });

    if (!checkpointRow) return c.json(errorBody("not-found", "checkpoint"), 404);
    if (checkpointRow.outcome !== "pending") {
      return c.json(errorBody("conflict", `checkpoint is ${checkpointRow.outcome}`), 409);
    }

    const resume = await deps.runEngine.resume({
      missionRunId: toMissionRunId(checkpointRow.missionRunId),
      signal: c.req.raw.signal,
    });
    if (isErr(resume)) {
      return c.json(errorBody("engine-rejected", String(resume.error)), 502);
    }

    const approval = await withTenant(deps.db, session.orgId, async (tx) => {
      const id_ = newApprovalId();
      const now = new Date();
      const inserted = await tx
        .insert(approvals)
        .values({
          id: id_,
          orgId: session.orgId,
          checkpointId: id,
          approverId: session.userId,
          outcome: "approved",
          note: body.note ?? null,
          createdAt: now,
        })
        .returning();
      await tx
        .update(checkpoints)
        .set({ outcome: "approved", resolvedAt: now, updatedAt: now })
        .where(and(eq(checkpoints.id, id), eq(checkpoints.orgId, session.orgId)));
      return inserted[0];
    });

    if (!approval) {
      return c.json(errorBody("internal-error", "approval-insert-failed"), 502);
    }
    return c.json(rowToApproval(approval as ApprovalRowLike), 200);
  });

  const rejectDef = createRoute({
    method: "post",
    path: "/{id}/reject",
    tags: ["checkpoints"],
    summary: "Reject a pending checkpoint (does not cancel the run).",
    request: {
      params: idParam,
      body: {
        content: { "application/json": { schema: CheckpointDecisionRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Rejection recorded.",
        content: { "application/json": { schema: ApprovalResponseSchema } },
      },
      404: {
        description: "Checkpoint not found in this org.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      409: {
        description: "Checkpoint is not pending.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(rejectDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const result = await withTenant(deps.db, session.orgId, async (tx) => {
      const checkpointRows = await tx
        .select()
        .from(checkpoints)
        .where(and(eq(checkpoints.id, id), eq(checkpoints.orgId, session.orgId)))
        .limit(1);
      const cp = checkpointRows[0];
      if (!cp) return { kind: "not-found" as const };
      if (cp.outcome !== "pending") {
        return { kind: "conflict" as const, outcome: cp.outcome };
      }
      const id_ = newApprovalId();
      const now = new Date();
      const inserted = await tx
        .insert(approvals)
        .values({
          id: id_,
          orgId: session.orgId,
          checkpointId: id,
          approverId: session.userId,
          outcome: "rejected",
          note: body.note ?? null,
          createdAt: now,
        })
        .returning();
      await tx
        .update(checkpoints)
        .set({ outcome: "rejected", resolvedAt: now, updatedAt: now })
        .where(and(eq(checkpoints.id, id), eq(checkpoints.orgId, session.orgId)));
      return { kind: "ok" as const, approval: inserted[0] };
    });

    if (result.kind === "not-found") return c.json(errorBody("not-found", "checkpoint"), 404);
    if (result.kind === "conflict") {
      return c.json(errorBody("conflict", `checkpoint is ${result.outcome}`), 409);
    }
    if (!result.approval) {
      return c.json(errorBody("internal-error", "approval-insert-failed"), 409);
    }
    return c.json(rowToApproval(result.approval as ApprovalRowLike), 200);
  });

  return app;
};
