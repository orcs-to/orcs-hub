# Implementation Plan: Real FetchApiClient + CORS

## Phase 1 — CORS in apps/api
- Add `hono/cors` middleware to `buildApp(...)` in `apps/api/src/app.ts`.
- Origin defaults to `http://localhost:3000`; reads `WEB_ORIGIN` env var.
- Allow credentials. Allow `Authorization` and `Content-Type` headers.
- `pnpm --filter @orcs-to/api test` still green.

## Phase 2 — Session token plumbing
- `apps/web/lib/session.ts`: `getSessionToken()` reads
  `window.localStorage["orcs.sessionToken"]` on the client; returns
  `null` on the server.

## Phase 3 — Real FetchApiClient
- Replace stub with a working implementation that maps every
  `ApiClient` method to the right HTTP route.
- Wire conversion: ISO date strings → `Date`, plain strings → branded
  IDs, response shapes → `Mission` / `MissionRun` / `Checkpoint` /
  `Receipt` / `Approval` / `RunEngineEvent`.
- Authorization header from `getSessionToken()`.
- Surface non-2xx responses as `Error("FetchApiClient: <method> failed:
  <status> <body-snippet>")`.

## Phase 4 — Loading + error boundaries
- `apps/web/app/loading.tsx` — generic skeleton.
- `apps/web/app/error.tsx` — generic error fallback (client component).

## Phase 5 — Tests
- Add `msw` 2.x dev dep to `apps/web/package.json`.
- New `apps/web/__tests__/fetch-api-client.test.ts` exercises a couple
  of routes against MSW (listMissions, getMission, approveCheckpoint).
- Asserts URL, method, Authorization header, parsed response shape.

## Phase 6 — Docs + metadata
- README "Run web against the api" section.
- `.changeset/api-real-fetch-client.md` patch for `@orcs-to/web`.
- `metadata.json` + `index.md` for the track.
