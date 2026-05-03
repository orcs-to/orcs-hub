import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import type { ApprovalPolicy, Assignee, RiskLevel } from "@orcs-to/core";
import { isErr, missionId as toMissionId, missionRunId as toMissionRunId } from "@orcs-to/core";
import { withTenant } from "@orcs-to/db";
import { approvals, auditEvents, checkpoints, missionRuns, missions } from "@orcs-to/db/schema";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import type { ApiDeps } from "../deps.js";
import {
  type ApprovalRowLike,
  type MissionRowLike,
  type MissionRunRowLike,
  type RunEventRowLike,
  rowToApproval,
  rowToCheckpoint,
  rowToMission,
  rowToMissionRun,
  rowToRunEvent,
} from "../loaders.js";
import { type ApiVariables, requireSession } from "../middleware/require-session.js";
import {
  CancelMissionRequestSchema,
  CancelMissionResponseSchema,
  CreateMissionRequestSchema,
  ErrorResponseSchema,
  ListApprovalsResponseSchema,
  ListCheckpointsResponseSchema,
  ListMissionRunsResponseSchema,
  ListMissionsQuerySchema,
  ListMissionsResponseSchema,
  ListRunEventsResponseSchema,
  MissionResponseSchema,
  MissionRunResponseSchema,
  MissionStatusSchema,
  StartMissionResponseSchema,
  z,
} from "../schemas.js";

const newMissionId = (): string => `msn_${Date.now().toString(36)}_${randomSuffix()}`;
const randomSuffix = (): string => Math.random().toString(36).slice(2, 8);

const errorBody = (error: string, reason?: string) =>
  reason !== undefined ? { error, reason } : { error };

const idParam = z.object({ id: z.string().min(1) });
const runParams = z.object({ id: z.string().min(1), runId: z.string().min(1) });

/**
 * Build the `/missions` route group. Every route is gated by
 * `requireSession`; every DB operation runs inside `withTenant(...)`
 * so Postgres RLS sees the active org.
 */
export const buildMissionRoutes = (deps: ApiDeps): OpenAPIHono<{ Variables: ApiVariables }> => {
  const app = new OpenAPIHono<{ Variables: ApiVariables }>();
  app.use("*", requireSession(deps.authProvider));

  const createRouteDef = createRoute({
    method: "post",
    path: "/",
    tags: ["missions"],
    summary: "Create a mission (status: draft).",
    request: {
      body: {
        content: { "application/json": { schema: CreateMissionRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Mission created.",
        content: { "application/json": { schema: MissionResponseSchema } },
      },
      400: {
        description: "Invalid input.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(createRouteDef, async (c) => {
    const session = c.get("session");
    const body = c.req.valid("json");
    const id = newMissionId();
    const now = new Date();

    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const inserted = await tx
        .insert(missions)
        .values({
          id,
          orgId: session.orgId,
          title: body.title,
          objective: body.objective,
          context: body.context,
          constraints: body.constraints as readonly string[],
          definitionOfDone: body.definitionOfDone as readonly string[],
          ownerId: session.userId,
          assignee: (body.assignee ?? null) as Assignee | null,
          riskLevel: body.riskLevel as RiskLevel,
          budgetMaxSpendUsd: body.budget.maxSpendUsd,
          budgetMaxSandboxSeconds: body.budget.maxSandboxSeconds,
          budgetMaxToolCalls: body.budget.maxToolCalls,
          budgetMaxWallClockSeconds: body.budget.maxWallClockSeconds,
          deadline: body.deadline ? new Date(body.deadline) : null,
          approvalPolicy: body.approvalPolicy as ApprovalPolicy,
          status: "draft",
          createdBy: session.userId,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return inserted[0];
    });

    if (!row) {
      return c.json(errorBody("internal-error", "insert-returned-no-row"), 400);
    }
    return c.json(rowToMission(row as MissionRowLike), 201);
  });

  const listRouteDef = createRoute({
    method: "get",
    path: "/",
    tags: ["missions"],
    summary: "List missions in the active org.",
    request: { query: ListMissionsQuerySchema },
    responses: {
      200: {
        description: "Paginated list of missions.",
        content: { "application/json": { schema: ListMissionsResponseSchema } },
      },
    },
  });

  app.openapi(listRouteDef, async (c) => {
    const session = c.get("session");
    const query = c.req.valid("query");

    const { items, total } = await withTenant(deps.db, session.orgId, async (tx) => {
      const where = query.status
        ? and(eq(missions.orgId, session.orgId), eq(missions.status, query.status))
        : eq(missions.orgId, session.orgId);
      const rows = await tx
        .select()
        .from(missions)
        .where(where)
        .orderBy(desc(missions.createdAt))
        .limit(query.limit)
        .offset(query.offset);
      const totalRow = await tx.select({ value: count() }).from(missions).where(where);
      return { items: rows, total: Number(totalRow[0]?.value ?? 0) };
    });

    return c.json(
      {
        items: items.map((r) => rowToMission(r as MissionRowLike)),
        total,
        limit: query.limit,
        offset: query.offset,
      },
      200,
    );
  });

  const getRouteDef = createRoute({
    method: "get",
    path: "/{id}",
    tags: ["missions"],
    summary: "Get a mission by id.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Mission found.",
        content: { "application/json": { schema: MissionResponseSchema } },
      },
      404: {
        description: "Mission not found in this org.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(getRouteDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(missions)
        .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "mission"), 404);
    return c.json(rowToMission(row as MissionRowLike), 200);
  });

  const startRouteDef = createRoute({
    method: "post",
    path: "/{id}/start",
    tags: ["missions"],
    summary: "Dispatch a mission to the run engine.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Mission dispatched.",
        content: { "application/json": { schema: StartMissionResponseSchema } },
      },
      404: {
        description: "Mission not found in this org.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      409: {
        description: "Mission is not in a startable state.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      502: {
        description: "Run engine refused the dispatch.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(startRouteDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");

    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(missions)
        .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "mission"), 404);
    if (row.status !== "draft" && row.status !== "ready") {
      return c.json(errorBody("conflict", `mission status is ${row.status}`), 409);
    }

    const mission = rowToMission(row as MissionRowLike);
    const startResult = await deps.runEngine.start({
      mission: {
        id: toMissionId(mission.id),
        orgId: session.orgId,
        title: mission.title,
        objective: mission.objective,
        context: mission.context,
        constraints: mission.constraints,
        definitionOfDone: mission.definitionOfDone,
        owner: session.userId,
        assignee: mission.assignee as Assignee | null,
        riskLevel: mission.riskLevel as RiskLevel,
        budget: mission.budget,
        deadline: mission.deadline ? new Date(mission.deadline) : null,
        approvalPolicy: mission.approvalPolicy as ApprovalPolicy,
        status: row.status as "draft" | "ready",
        createdAt: new Date(mission.createdAt),
        updatedAt: new Date(mission.updatedAt),
      },
      signal: c.req.raw.signal,
    });

    if (isErr(startResult)) {
      const reason =
        typeof startResult.error === "object" && "reason" in startResult.error
          ? startResult.error.reason
          : String(startResult.error);
      return c.json(errorBody("engine-rejected", reason), 502);
    }

    await withTenant(deps.db, session.orgId, async (tx) => {
      await tx
        .update(missions)
        .set({ status: "running", updatedAt: new Date() })
        .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)));
    });

    return c.json({ missionRunId: startResult.value, status: "running" as const }, 200);
  });

  const cancelRouteDef = createRoute({
    method: "post",
    path: "/{id}/cancel",
    tags: ["missions"],
    summary: "Cancel a running mission.",
    request: {
      params: idParam,
      body: {
        content: { "application/json": { schema: CancelMissionRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Mission cancelled.",
        content: { "application/json": { schema: CancelMissionResponseSchema } },
      },
      404: {
        description: "Mission not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      409: {
        description: "Mission is already terminal.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(cancelRouteDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const { row, run } = await withTenant(deps.db, session.orgId, async (tx) => {
      const missionRows = await tx
        .select()
        .from(missions)
        .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
        .limit(1);
      const m = missionRows[0];
      const runRows = m
        ? await tx
            .select()
            .from(missionRuns)
            .where(eq(missionRuns.missionId, id))
            .orderBy(desc(missionRuns.startedAt))
            .limit(1)
        : [];
      return { row: m, run: runRows[0] };
    });

    if (!row) return c.json(errorBody("not-found", "mission"), 404);
    if (row.status === "succeeded" || row.status === "failed" || row.status === "cancelled") {
      return c.json(errorBody("conflict", `mission status is ${row.status}`), 409);
    }

    if (run) {
      const cancelResult = await deps.runEngine.cancel({
        missionRunId: toMissionRunId(run.id),
        reason: body.reason,
        signal: c.req.raw.signal,
      });
      // `not-found` / `already-terminal` are not failures — the engine
      // says the run is already gone, which is the state we want. We
      // still flip the mission row to `cancelled` for consistency.
      void cancelResult;
    }

    await withTenant(deps.db, session.orgId, async (tx) => {
      await tx
        .update(missions)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)));
    });

    return c.json({ status: "cancelled" as const }, 200);
  });

  const listRunsDef = createRoute({
    method: "get",
    path: "/{id}/runs",
    tags: ["missions"],
    summary: "List runs for a mission.",
    request: { params: idParam },
    responses: {
      200: {
        description: "List of mission runs (newest first).",
        content: { "application/json": { schema: ListMissionRunsResponseSchema } },
      },
      404: {
        description: "Mission not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(listRunsDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");

    const { mission, runs } = await withTenant(deps.db, session.orgId, async (tx) => {
      const m = (
        await tx
          .select()
          .from(missions)
          .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
          .limit(1)
      )[0];
      if (!m) return { mission: undefined, runs: [] };
      const rows = await tx
        .select()
        .from(missionRuns)
        .where(and(eq(missionRuns.missionId, id), eq(missionRuns.orgId, session.orgId)))
        .orderBy(desc(missionRuns.startedAt));
      return { mission: m, runs: rows };
    });

    if (!mission) return c.json(errorBody("not-found", "mission"), 404);
    return c.json({ items: runs.map((r) => rowToMissionRun(r as MissionRunRowLike)) }, 200);
  });

  const getRunDef = createRoute({
    method: "get",
    path: "/{id}/runs/{runId}",
    tags: ["missions"],
    summary: "Get a single mission run.",
    request: { params: runParams },
    responses: {
      200: {
        description: "Run found.",
        content: { "application/json": { schema: MissionRunResponseSchema } },
      },
      404: {
        description: "Run not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(getRunDef, async (c) => {
    const session = c.get("session");
    const { id, runId } = c.req.valid("param");
    const row = await withTenant(deps.db, session.orgId, async (tx) => {
      const rows = await tx
        .select()
        .from(missionRuns)
        .where(
          and(
            eq(missionRuns.id, runId),
            eq(missionRuns.missionId, id),
            eq(missionRuns.orgId, session.orgId),
          ),
        )
        .limit(1);
      return rows[0];
    });
    if (!row) return c.json(errorBody("not-found", "mission-run"), 404);
    return c.json(rowToMissionRun(row as MissionRunRowLike), 200);
  });

  const listCheckpointsDef = createRoute({
    method: "get",
    path: "/{id}/checkpoints",
    tags: ["missions", "checkpoints"],
    summary: "List checkpoints for the runs of a mission.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Checkpoints for this mission's runs.",
        content: { "application/json": { schema: ListCheckpointsResponseSchema } },
      },
      404: {
        description: "Mission not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(listCheckpointsDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");

    const result = await withTenant(deps.db, session.orgId, async (tx) => {
      const m = (
        await tx
          .select({ id: missions.id })
          .from(missions)
          .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
          .limit(1)
      )[0];
      if (!m) return null;
      const runs = await tx
        .select({ id: missionRuns.id })
        .from(missionRuns)
        .where(and(eq(missionRuns.missionId, id), eq(missionRuns.orgId, session.orgId)));
      const runIds = runs.map((r) => r.id);
      if (runIds.length === 0) return [];
      const rows = await tx
        .select()
        .from(checkpoints)
        .where(eq(checkpoints.orgId, session.orgId))
        .orderBy(desc(checkpoints.createdAt));
      const runIdSet = new Set(runIds);
      return rows.filter((r) => runIdSet.has(r.missionRunId));
    });

    if (result === null) return c.json(errorBody("not-found", "mission"), 404);
    return c.json({ items: result.map((r) => rowToCheckpoint(r)) }, 200);
  });

  const listApprovalsDef = createRoute({
    method: "get",
    path: "/{id}/approvals",
    tags: ["missions", "approvals"],
    summary: "List approvals across all checkpoints of all runs of a mission.",
    request: { params: idParam },
    responses: {
      200: {
        description: "Approvals for this mission's checkpoints.",
        content: { "application/json": { schema: ListApprovalsResponseSchema } },
      },
      404: {
        description: "Mission not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(listApprovalsDef, async (c) => {
    const session = c.get("session");
    const { id } = c.req.valid("param");

    const result = await withTenant(deps.db, session.orgId, async (tx) => {
      const m = (
        await tx
          .select({ id: missions.id })
          .from(missions)
          .where(and(eq(missions.id, id), eq(missions.orgId, session.orgId)))
          .limit(1)
      )[0];
      if (!m) return null;
      const runRows = await tx
        .select({ id: missionRuns.id })
        .from(missionRuns)
        .where(and(eq(missionRuns.missionId, id), eq(missionRuns.orgId, session.orgId)));
      if (runRows.length === 0) return [];
      const runIds = runRows.map((r) => r.id);
      const checkpointRows = await tx
        .select({ id: checkpoints.id })
        .from(checkpoints)
        .where(
          and(eq(checkpoints.orgId, session.orgId), inArray(checkpoints.missionRunId, runIds)),
        );
      if (checkpointRows.length === 0) return [];
      const checkpointIds = checkpointRows.map((cp) => cp.id);
      const approvalRows = await tx
        .select()
        .from(approvals)
        .where(
          and(eq(approvals.orgId, session.orgId), inArray(approvals.checkpointId, checkpointIds)),
        )
        .orderBy(desc(approvals.createdAt));
      return approvalRows;
    });

    if (result === null) return c.json(errorBody("not-found", "mission"), 404);
    return c.json({ items: result.map((r) => rowToApproval(r as ApprovalRowLike)) }, 200);
  });

  const listRunEventsDef = createRoute({
    method: "get",
    path: "/{id}/runs/{runId}/events",
    tags: ["missions", "events"],
    summary: "List lifecycle events for a single mission run.",
    request: { params: runParams },
    responses: {
      200: {
        description: "Run events (oldest first).",
        content: { "application/json": { schema: ListRunEventsResponseSchema } },
      },
      404: {
        description: "Mission run not found.",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(listRunEventsDef, async (c) => {
    const session = c.get("session");
    const { id, runId } = c.req.valid("param");

    const result = await withTenant(deps.db, session.orgId, async (tx) => {
      const run = (
        await tx
          .select({ id: missionRuns.id })
          .from(missionRuns)
          .where(
            and(
              eq(missionRuns.id, runId),
              eq(missionRuns.missionId, id),
              eq(missionRuns.orgId, session.orgId),
            ),
          )
          .limit(1)
      )[0];
      if (!run) return null;
      const rows = await tx
        .select()
        .from(auditEvents)
        .where(
          and(
            eq(auditEvents.orgId, session.orgId),
            eq(auditEvents.resource, `mission_run:${runId}`),
          ),
        )
        .orderBy(asc(auditEvents.at));
      return rows;
    });

    if (result === null) return c.json(errorBody("not-found", "mission-run"), 404);
    const items = result
      .map((r) => rowToRunEvent(r as RunEventRowLike))
      .filter((e): e is NonNullable<typeof e> => e !== null);
    return c.json({ items }, 200);
  });

  // Reference unused MissionStatusSchema so OpenAPI registers it as a
  // shared component for clients that introspect the doc.
  void MissionStatusSchema;

  return app;
};
