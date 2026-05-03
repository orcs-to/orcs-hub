# Implementation Plan: Listing routes

## Phase 1 — Schemas + loaders (apps/api)
- Add zod schemas to `apps/api/src/schemas.ts`:
  - `ClanResponseSchema`, `ListClansResponseSchema`
  - `OrcResponseSchema`, `ListOrcsResponseSchema`
  - `ListReceiptsQuerySchema`, `ListReceiptsResponseSchema`
  - `ListApprovalsResponseSchema`
  - `RunEventResponseSchema`, `ListRunEventsResponseSchema`
- Add `rowToClan`, `rowToOrc`, `rowToRunEvent` to `apps/api/src/loaders.ts`.
- `pnpm --filter @orcs-to/api typecheck` green.

## Phase 2 — Clans + Orcs routes
- Create `apps/api/src/routes/clans.ts` with `GET /` and `GET /:id`.
- Create `apps/api/src/routes/orcs.ts` with `GET /` and `GET /:id`.
- Mount in `apps/api/src/app.ts` (only when `db` is wired, mirroring
  the existing pattern).

## Phase 3 — Org-wide receipts list
- Create `apps/api/src/routes/receipts-list.ts` with `GET /`.
- Query params: `limit`, `offset`, `since` (ISO date).
- Mount at `/receipts` in `apps/api/src/app.ts`.

## Phase 4 — Mission-scoped approvals + run events
- Extend `apps/api/src/routes/missions.ts`:
  - `GET /:id/approvals` flattens approvals from all checkpoints of all
    runs of the mission.
  - `GET /:id/runs/:runId/events` queries `audit_events` with
    `resource = "mission_run:<runId>"`.

## Phase 5 — API tests
- Extend `apps/api/src/app.test.ts` with stub-deps tests:
  - `GET /clans` 401 without token; 200 with stub deps; 404 for unknown id.
  - Same for `/orcs`, `/receipts`, mission approvals, run events.
- Tests use a fake `OrcsDb` shape via `as unknown as OrcsDb` because
  the existing pattern uses it for unit-level routing tests; deeper
  DB-backed coverage stays in `integration.test.ts` (gated by
  testcontainers + Docker).
- Optional: extend `integration.test.ts` if the migration scope is
  small.

## Phase 6 — Web client + tests
- Update `apps/web/lib/api.ts`:
  - Add wire types: `WireClan`, `WireOrc`, `WireApproval`, `WireRunEvent`.
  - Add wire mappers: `wireToClan`, `wireToOrc`, `wireToApproval`,
    `wireToRunEvent`.
  - Replace fixture fallbacks for `listClans`, `listOrcs`, `listReceipts`,
    `listApprovals`, `listRunEvents` with real fetch calls.
- Extend `apps/web/__tests__/fetch-api-client.test.ts` with msw tests
  for each new fetch method.
- `pnpm --filter @orcs-to/web test` green.

## Phase 7 — Docs + metadata
- `.changeset/listing-routes.md` — patch for `@orcs-to/api`,
  `@orcs-to/web`.
- `metadata.json` + `index.md` for the track.
- `pnpm verify` green workspace-wide.
