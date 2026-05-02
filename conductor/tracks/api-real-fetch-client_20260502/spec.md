# Specification: Real FetchApiClient + CORS

**Track ID:** api-real-fetch-client_20260502
**Type:** Feature
**Created:** 2026-05-03
**Status:** Active

## Summary

Wave 2 shipped `apps/api` with mission CRUD/checkpoint/receipt routes and
`apps/web` with five views consuming a `MockApiClient`. This track replaces
the `FetchApiClient` stub with a real HTTP implementation, adds CORS to
the API so the browser can talk to it, and wires the two apps end-to-end.

## Context

`apps/web/lib/api.ts` exposes an `ApiClient` interface and an `apiClient()`
factory. Today the factory always returns `MockApiClient`; the
`FetchApiClient` is a stub that throws on every call. The real API
(`apps/api`) is feature-complete behind `requireSession`. The remaining
gap is the wire format conversion (ISO date strings → `Date`, branded
ID coercion) plus a working session-token plumbing path so the browser
can authenticate.

## User Story

- **As an operator**, I run `pnpm --filter @orcs-to/api dev` and
  `NEXT_PUBLIC_USE_MOCK_API=0 pnpm --filter @orcs-to/web dev` and the
  control plane talks to the real API.
- **As a developer**, I write a UI feature against the same `ApiClient`
  interface; no view code changes when we swap implementations.
- **As a tester**, I exercise the `FetchApiClient` against `msw`-mocked
  HTTP fixtures so the wire conversions are pinned by tests.

## Out of Scope

- Real authentication flow. `getSessionToken()` is a placeholder reading
  from `localStorage`; a future track wires Better Auth into the browser.
- SSE / websocket streaming for `RunEngineEvent` (still fixtures).
- Retry / backoff / optimistic update strategies.
- Production-grade error UX (loading + error boundaries are bare-bones).

## Design Decisions

- **One client, two implementations.** `MockApiClient` stays. Tests can
  pick either by setting `NEXT_PUBLIC_USE_MOCK_API`.
- **Wire ↔ domain conversion lives in `lib/api.ts`.** Mappers turn
  `MissionResponse` (ISO strings, plain strings for IDs) into the core
  domain types (`Date`, branded IDs) the UI already consumes.
- **`getSessionToken()` is a tiny module** (`lib/session.ts`) so future
  auth tracks have one obvious place to swap the source. It reads
  `localStorage` on the client; on the server it returns `null` and the
  Server Component gets a 401 (rendered via `error.tsx`).
- **CORS** uses the built-in `hono/cors` middleware. Origin defaults to
  `http://localhost:3000`; configurable via `WEB_ORIGIN` env var. Allow
  credentials, allow `Authorization` header.
- **Tests use MSW**. We pin one assertion per `ApiClient` method that
  proves URL + method + auth header + response parsing.

## Acceptance Criteria

- `FetchApiClient` implements every method on `ApiClient` (no longer
  throws).
- CORS configured on `apps/api`; preflight `OPTIONS` works.
- `apps/web` factory returns the real client when
  `NEXT_PUBLIC_USE_MOCK_API !== "1"`.
- New `apps/web/__tests__/fetch-api-client.test.ts` covers a couple of
  routes against MSW.
- Wave-1 e2e smoke and wave-2 web tests still pass.
- `pnpm verify` is green workspace-wide (modulo pre-existing
  Docker/testcontainers integration tests that need Docker on the host).
