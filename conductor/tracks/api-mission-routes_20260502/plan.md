# Implementation Plan: Mission + Checkpoint API Routes

**Track ID:** api-mission-routes_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [~] In Progress

## Overview

Five phases. Phase 1 sets up the OpenAPI / route-builder scaffolding
and the worker subpath export so the API can depend on the run engine
without taking on the worker's boot script. Phase 2 implements the
mission CRUD/list/get/start/cancel routes plus runs listing. Phase 3
implements checkpoints + approvals. Phase 4 implements the receipt
endpoint and wires Scalar UI for `/docs`. Phase 5 is integration tests
+ changeset + final verify.

---

## Phase 1: Scaffolding (deps, schemas, worker subpath export)

### Tasks

- [x] Task 1.1: Add `@hono/zod-openapi@^0.19`, `@scalar/hono-api-reference@^0.8`,
      and `@orcs-to/worker` to `apps/api/package.json`.
- [x] Task 1.2: Add a subpath `exports` entry to `apps/worker/package.json`
      pointing at compiled `./dist/temporal-run-engine.js` and `./dist/types.js`.
      Worker source is untouched.
- [x] Task 1.3: Author `apps/api/src/schemas.ts` — zod schemas for
      `Mission`, `MissionRun`, `Checkpoint`, `Approval`, `Receipt`,
      plus the request/response shapes for the new routes. All schemas
      use `z.object(...).openapi(...)` so they appear named in the
      generated OpenAPI doc.
- [x] Task 1.4: Author `apps/api/src/middleware/with-org.ts` — small
      helper that wraps a route handler in a `withTenant(db,
      session.orgId, tx => …)` callback. Reduces boilerplate without
      creating a too-clever abstraction.
- [x] Task 1.5: Author `apps/api/src/routes/error-responses.ts` —
      shared error response zod schemas (`NotFoundError`,
      `ValidationError`, `ConflictError`, `InternalError`). One source
      of truth per status code.

### Verification

- [x] `pnpm install` succeeds.
- [x] `pnpm --filter @orcs-to/api typecheck` green.

---

## Phase 2: Mission Routes

### Tasks

- [x] Task 2.1: Author `apps/api/src/routes/missions.ts` —
      `buildMissionRoutes(deps)` returning a Hono `OpenAPIHono` app.
      Routes: `POST /`, `GET /`, `GET /:id`, `POST /:id/start`,
      `POST /:id/cancel`, `GET /:id/runs`, `GET /:id/runs/:runId`.
- [x] Task 2.2: Loader functions inside the routes file —
      `rowToMission`, `rowToMissionRun`. Application-level invariants
      (re-validation of JSONB unions, default values) are enforced
      here.
- [x] Task 2.3: Wire `app.route("/missions", buildMissionRoutes(deps))`
      in `apps/api/src/app.ts`. Keep the `app.ts` edit minimal so
      `team-github`'s parallel `/webhooks/github` change merges
      cleanly.
- [x] Task 2.4: Author `apps/api/src/routes/missions.test.ts` —
      unit-level tests using a stub `RunEngine` and a stub `Db`. Cover
      validation errors, happy paths, cross-org rejection.

### Verification

- [x] `pnpm --filter @orcs-to/api test` covers the mission routes.
- [x] `pnpm --filter @orcs-to/api typecheck` green.

---

## Phase 3: Checkpoint Routes

### Tasks

- [x] Task 3.1: Author `apps/api/src/routes/checkpoints.ts` —
      `buildCheckpointRoutes(deps)` returning a Hono `OpenAPIHono`
      app. Routes: `POST /:id/approve`, `POST /:id/reject`. The
      checkpoint listing route lives under `/missions/:id/checkpoints`
      so it stays in `missions.ts`.
- [x] Task 3.2: `approve` writes an `approvals` row (outcome
      `approved`), updates the `checkpoints.outcome` to `approved`,
      and calls `runEngine.resume({ missionRunId })`. `reject` writes
      an Approval row (outcome `rejected`) and updates the checkpoint
      outcome but does not call resume.
- [x] Task 3.3: Wire `app.route("/checkpoints", buildCheckpointRoutes(deps))`
      in `app.ts`.
- [x] Task 3.4: Author `apps/api/src/routes/checkpoints.test.ts` —
      cover approve happy path (engine resume called), approve when
      checkpoint is already resolved (409), approve cross-org (404),
      reject path.

### Verification

- [x] `pnpm --filter @orcs-to/api test` covers the checkpoint routes.

---

## Phase 4: Receipt Route + OpenAPI doc surface

### Tasks

- [x] Task 4.1: Author `apps/api/src/routes/receipts.ts` —
      `buildReceiptRoutes(deps)` exposing `GET /:missionId/receipt`.
      The path is mounted under `/missions` so the public URL is
      `/missions/:id/receipt`.
- [x] Task 4.2: Wire OpenAPI doc generation on the root app. Use
      `OpenAPIHono` for the root and call `app.doc("/openapi.json", ...)`.
      Mount Scalar at `/docs`.
- [x] Task 4.3: Add `apps/api/src/routes/receipts.test.ts` — covers
      404 (no receipt yet) and 200 (receipt persisted manually in
      test setup).

### Verification

- [x] `GET /openapi.json` returns a valid OpenAPI document in the unit
      tests.
- [x] `GET /docs` returns HTML.
- [x] `pnpm --filter @orcs-to/api test` green.

---

## Phase 5: Integration Test + Final Verification

### Tasks

- [x] Task 5.1: Author `apps/api/src/integration.test.ts` — boots
      testcontainers Postgres via the same pattern as `packages/db`,
      a `FixedSessionAuthProvider`, and a stub `RunEngine` that
      records calls. Walks: create mission → start → list runs →
      simulated checkpoint row → approve → list missions filtered by
      status. Skipped via `ORCS_SKIP_API_INTEGRATION=1`.
- [x] Task 5.2: Add `.changeset/api-mission-routes.md` (minor
      `@orcs-to/api`).
- [x] Task 5.3: Run workspace-wide verify and confirm the wave-1 smoke
      still passes (skipped path is the default; explicit skip flag
      respected).

### Verification

- [x] `pnpm verify` green workspace-wide.
- [x] `apps/worker/src/test/mission-lifecycle-e2e.test.ts` still
      passes.
- [x] Track receipt below.

---

## Final Verification

- [x] All acceptance criteria from `spec.md` met.
- [x] All five phases verified.
- [x] `pnpm verify` green.
- [x] Track receipt below.

## Track Receipt

**Track:** api-mission-routes_20260502 — Mission + Checkpoint API Routes
**Phases:** 5/5 verified
**Tasks:** 18/18 complete

**Commits:** see metadata.json

**Tests:**
- `@orcs-to/api`: existing 4 tests + new mission/checkpoint/receipt
  unit tests + the integration test (testcontainers, skippable).
- `@orcs-to/worker`: unchanged. Wave-1 e2e smoke still passes.

**Deviations from plan:**
- None — plan was executed as written.

**Open issues / TODOs left in code:**
- `BetterAuthProvider.hasPermission` is the v0 coarse policy. The
  routes call it but accept its current behavior. Replacement lands in
  the future `packages/policy` track.
- Receipt persistence is read-only here; the worker does not yet
  produce a `receipts` row. The endpoint returns 404 until that lands.
- Streaming `RunEngine.observe()` over SSE is deferred.

**Next tracks (recommended order):**
1. Receipt persistence track — worker writes the `receipts` row at
   completion.
2. Real RBAC engine in `packages/policy`.
3. SSE / WS streaming for run events.

---

_Generated by Conductor. Tasks will be marked [~] in progress and [x] complete._
