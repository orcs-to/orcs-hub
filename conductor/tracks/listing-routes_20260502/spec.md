# Specification: Listing routes (clans, orcs, receipts, approvals, events)

**Track ID:** listing-routes_20260502
**Type:** Feature
**Created:** 2026-05-03
**Status:** Active

## Summary

Wave 2 left `apps/web` falling back to in-memory fixtures for five list
methods on `ApiClient` because no API routes existed for them
(`listClans`, `listOrcs`, `listReceipts`, `listApprovals`,
`listRunEvents`). Ship the missing GET routes on `apps/api` and rewire
`FetchApiClient` to call them.

## Context

`apps/api` exposes mission CRUD, checkpoint approve/reject, and the
mission-scoped receipt route. The Drizzle schemas for `clans`, `orcs`,
`receipts`, `approvals`, `audit_events` already exist in `packages/db`.
RLS is enforced per-org via `withTenant(...)`. The web client has wire
mappers ready for `Mission`, `MissionRun`, `Checkpoint`, `Receipt`; new
mappers are needed for `Clan`, `Orc`, `Approval`, `RunEngineEvent`.

## User Story

- **As an operator**, I open the Clans view and see real clan rows from
  my org, not a hard-coded fixture.
- **As an operator**, I open the Receipts view and see all receipts in
  my org, paginated.
- **As an operator**, I open a checkpointed mission and see the actual
  approvals and run events for it.
- **As an integrator**, I read the OpenAPI doc and find typed
  request/response schemas for every new route.

## Out of Scope

- Mutations on clans/orcs (creation, membership editing). v0 is
  read-only — workers create these rows via separate flows.
- SSE/websocket streaming of `RunEngineEvent`s — `listRunEvents` returns
  the historical event list backed by `audit_events` filtered to the
  given run.
- Cross-tenant admin queries.
- Cursor-style pagination. Limit/offset is enough for v0.

## Design Decisions

- **One file per resource** (`routes/clans.ts`, `routes/orcs.ts`,
  `routes/events.ts`). Mission-scoped nested routes (`/missions/:id/approvals`,
  `/missions/:id/runs/:runId/events`) live in `routes/missions.ts` to
  keep all `/missions/...` paths discoverable in one place.
- **Tenancy enforcement via `withTenant`.** Cross-tenant access surfaces
  as 404, never 403 — same convention as the existing mission route.
- **Pagination shape**: `{ items, total, limit, offset }` (matching
  `ListMissionsResponseSchema`) for the receipts list. Mission-scoped
  lists (approvals, events) return `{ items }` to match
  `ListCheckpointsResponseSchema` / `ListMissionRunsResponseSchema`.
- **Run events use `audit_events`** filtered by `resource =
  "mission_run:<runId>"`. The worker writes one row per lifecycle
  transition. Replay is best-effort: if a future track adds a
  dedicated table, the route swaps without changing the wire shape.
- **Loaders for Clan / Orc / RunEvent** join `apps/api/src/loaders.ts`
  next to `rowToMission`. Single source of truth for row → wire shape.
- **Web client**: `FetchApiClient` calls the new routes and removes the
  fallback-to-fixture branches for the five methods. `MockApiClient`
  keeps using fixtures.
- **Tests** mirror the wave-2 pattern: `app.test.ts` adds 7 new
  request-tests using a stub `AuthProvider` (no DB). MSW-backed wire
  tests in `apps/web/__tests__/fetch-api-client.test.ts` pin URL +
  shape for each method.

## Acceptance Criteria

- 7 new GET routes wired in `apps/api`:
  - `GET /clans`
  - `GET /clans/:id`
  - `GET /orcs`
  - `GET /orcs/:id`
  - `GET /receipts` (paginated)
  - `GET /missions/:id/approvals`
  - `GET /missions/:id/runs/:runId/events`
- Each route requires session, runs in `withTenant`, validates query/
  params with zod, surfaces cross-tenant access as 404.
- OpenAPI doc registers a typed schema for every new request/response.
- `apps/web/lib/api.ts` `FetchApiClient` calls the new routes and no
  longer falls back to fixtures for the five methods.
- New web msw tests cover each new fetch method.
- `apps/api` tests pass with stub deps.
- `pnpm verify` green workspace-wide.
- Wave-1 e2e smoke + wave-2 web tests still pass.
