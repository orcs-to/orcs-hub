# Specification: Mission + Checkpoint API Routes

**Track ID:** api-mission-routes_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Ship the mission lifecycle and checkpoint approval surface in `apps/api`.
The Wave 1 work brought up Better Auth (`requireSession` middleware,
`/me` route) and the Temporal-backed `RunEngine`. This track is the
glue: HTTP routes that authenticated operators use to create missions,
start them, observe the runs, approve or reject checkpoints, and read
the receipt at the end.

## Context

`apps/api` today exposes only `/health` and `/me`. The killer demo
("missions in, receipts out") needs the full create → start → checkpoint
→ approve → succeed → read-receipt arc reachable over HTTP. The
Temporal `RunEngine` is the dispatch surface for `start`, `cancel`, and
the approval signal that resumes a checkpointed workflow. Postgres is
the source of truth for missions, runs, checkpoints, approvals, and
receipts; tenancy is enforced via Postgres RLS, gated on application
side by `withTenant(db, orgId, ...)`.

This track does **not** redesign the persistence model — it consumes
the schema and helpers shipped in `repo-skeleton` and `temporal-worker`.
It also does **not** change the `RunEngine` interface — the API depends
on the abstract `RunEngine` from `@orcs-to/core` and the production
wiring in `apps/api/src/index.ts` constructs a `TemporalRunEngine`.

## User Story

- **As an orcs operator**, I want to `POST /missions` with a mission
  body and get a `Mission` back, so I can durably register intent before
  starting execution.
- **As an orcs operator**, I want to `POST /missions/:id/start` to
  dispatch the mission to the run engine and get back the new
  `MissionRunId`.
- **As a reviewer**, I want to `POST /checkpoints/:id/approve` (or
  `…/reject`) to record my decision and unblock (or terminate) the
  workflow that is currently checkpointed.
- **As an auditor**, I want to `GET /missions/:id/receipt` to read the
  trust artifact for a completed mission.
- **As an integrator**, I want a generated OpenAPI document at
  `GET /openapi.json` and a Swagger UI at `GET /docs`, so I can drive
  the API from typed clients.

## Acceptance Criteria

- [ ] All routes from the brief implemented:
  - `POST /missions` (create draft)
  - `GET /missions` (paginated list, filterable by `status`)
  - `GET /missions/:id`
  - `POST /missions/:id/start` (dispatch via RunEngine)
  - `POST /missions/:id/cancel`
  - `GET /missions/:id/runs`
  - `GET /missions/:id/runs/:runId`
  - `GET /missions/:id/checkpoints`
  - `POST /checkpoints/:id/approve`
  - `POST /checkpoints/:id/reject`
  - `GET /missions/:id/receipt`
- [ ] Every mutating route requires a session via `requireSession`.
- [ ] Every DB operation runs inside `withTenant(db, orgId, tx => …)`,
      with `orgId` taken from the resolved session.
- [ ] All inputs validated with `zod`. 4xx for validation/precondition
      failures; 5xx for unexpected adapter errors.
- [ ] Cross-org access denied — a request whose session resolves to
      `org_a` cannot read a `org_b` mission; the route returns 404.
- [ ] OpenAPI spec generated via `@hono/zod-openapi`; `GET /openapi.json`
      returns the spec; `GET /docs` serves Scalar UI.
- [ ] Approve/reject calls persist an `Approval` row and signal the
      workflow via `RunEngine.resume()` (approve) — reject also writes
      an Approval row but does not signal (reviewer cancel is an
      explicit `/missions/:id/cancel` call; v0 keeps the two routes
      semantically distinct).
- [ ] Tests use Hono's `app.request(...)` in unit tests and a stub
      `RunEngine` for dispatch. Integration test boots a testcontainers
      Postgres for tenancy + persistence verification.
- [ ] `pnpm verify` green workspace-wide. Wave-1 e2e smoke
      (`apps/worker/src/test/mission-lifecycle-e2e.test.ts`) still
      passes.

## Dependencies

- `repo-skeleton_20260502` (closed) — DB schema, RLS policies,
  `withTenant` helper, Result types.
- `temporal-worker_20260502` (closed) — `TemporalRunEngine`,
  `RunEngine` interface, signal-based approval flow.
- `better-auth_20260502` (closed) — `requireSession` middleware,
  `BetterAuthProvider`.

## Out of Scope

- Real RBAC. `BetterAuthProvider.hasPermission` is the v0 coarse policy
  (owner/admin → all, member → r/w, viewer → r). We call it on each
  route and accept its current behavior. A future `packages/policy`
  track replaces the implementation behind the same call site.
- Streaming run events. `RunEngine.observe()` exists but the v0 HTTP
  surface only exposes the durable `mission_runs` row state. SSE/WS
  streaming is a follow-up.
- Receipt creation. The Temporal workflow already produces a synthetic
  receipt id at completion; persistent `receipts` row writes land in a
  later track. `GET /missions/:id/receipt` returns 404 when the row is
  not present and the row payload when it is.
- Mission edits after `draft`. `PATCH /missions/:id` is deferred to a
  follow-up track that addresses the "mission contract is immutable
  after start" question.
- Webhooks. `team-github` is adding `/webhooks/github` to the same
  `app.ts`; we coordinate on the import surface only.

## Technical Notes

- **Route grouping.** Each top-level resource gets its own
  `routes/<resource>.ts` builder. `app.ts` mounts the group with
  `app.route("/missions", buildMissionRoutes(deps))`. Each builder
  takes a `BuildRoutesDeps` containing the auth provider, db, and run
  engine — keeps construction dependency-injected for tests.
- **Zod + OpenAPI.** Use `@hono/zod-openapi` 0.19.x (the highest line
  compatible with our `zod@3.24.1` pin; the 1.x major requires zod 4).
  Each route is declared with `createRoute({ method, path, request,
  responses })` so the OpenAPI doc is the single source of truth.
- **Scalar UI.** `@scalar/hono-api-reference` 0.8.x — Hono peer
  `^4.0.0`, compatible with our `4.6.14`.
- **Worker exports.** `apps/worker/package.json` gains a subpath
  `exports` entry for the compiled `temporal-run-engine.js` so the API
  can import the dispatch surface without depending on the worker's
  boot script. The worker source is untouched.
- **Tenancy.** Every read/write uses `withTenant(db, session.orgId, ...)`.
  Cross-org access produces an empty result set (RLS) which we surface
  as a 404. The mutating routes also re-check the row's org matches the
  session's org as a belt-and-braces guard, even though RLS already
  enforces it.
- **Approve / reject semantics.** Approve writes an Approval row with
  outcome `approved` and signals the workflow via `RunEngine.resume()`.
  Reject writes an Approval row with outcome `rejected`; the workflow
  is left running so the operator can decide whether to formally
  `POST /missions/:id/cancel` it or escalate. Documented in TSDoc on
  the route handlers.
- **Mission `status` transitions.** `start` requires status `draft` or
  `ready`, then sets it to `running` *before* the dispatch (so a
  failed dispatch can be reverted to `ready`). `cancel` sets status to
  `cancelled` after the engine reports it has cancelled.
- **AbortSignal plumbing.** Every adapter call receives the request's
  `AbortSignal` so a cancelled HTTP request does not block the engine.
- **No default exports.** All route builders use named exports; files
  are kebab-case.

## Definition of Done

A reviewer can:
1. Start the API and the worker, sign up via Better Auth, hit
   `POST /missions`, then `POST /missions/:id/start`, observe the run
   reach a checkpoint, hit `POST /checkpoints/:id/approve`, and read
   `GET /missions/:id/receipt` — round-trip works.
2. Open `http://localhost:3001/docs` and see the full route catalog.
3. Run `pnpm verify` on a fresh clone — green.
4. Read `apps/api/src/routes/missions.ts` and understand the
   tenancy-and-dispatch story without leaving the file.

---

_Generated by Conductor. Review and edit as needed._
