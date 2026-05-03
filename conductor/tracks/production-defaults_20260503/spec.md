# Specification: Production Defaults (Web Live API + API BetterAuthProvider)

**Track ID:** production-defaults_20260503
**Type:** Feature
**Created:** 2026-05-03
**Status:** Draft

## Summary

orcs is going public. Today's defaults favor "developer running locally without setup": `apps/web` defaults to `MockApiClient`, `apps/api` defaults to `NoopAuthProvider`. Production users need the opposite — defaults that "just work" with the live stack. This track flips the polarity:

- `apiClient()` returns `FetchApiClient` by default; `NEXT_PUBLIC_USE_MOCK_API=1` opts back into the in-memory mock.
- `apps/api` constructs `BetterAuthProvider` by default when `ORCS_DATABASE_URL` + `ORCS_AUTH_SECRET` are present; falls back to `NoopAuthProvider` (with a warning log) otherwise so the surface is still bootable for `/health` smoke checks. `ORCS_AUTH=noop` opts back into the no-op explicitly.
- Better Auth's HTTP routes (`/api/auth/*`) are mounted on the same Hono app so `summon`'s bootstrap-user POST works against the live api server, not just the standalone Better Auth instance.
- A minimal sign-in page lives at `/sign-in`; an `apps/web/middleware.ts` redirects unauthenticated users.

## Context

`api-real-fetch-client_20260502` and `web-control-plane_20260502` shipped both clients side-by-side. `better-auth_20260502` shipped `BetterAuthProvider`. None of those tracks flipped defaults. Today the OSS user who runs `pnpm dev` two terminals over still gets the mock UI talking to a no-op API — discovery-friendly, but it hides the real auth path. With public release imminent we want `pnpm dev` to land the user in the production-shaped flow, while keeping the mock available behind one env var for the demo tour.

## User Story

- **As a new orcs user** running `pnpm dev`, I want the web UI to talk to my live local api by default so I see real data the moment I sign in.
- **As a demo viewer** wanting to poke around the UI without running the api, I want one env var (`NEXT_PUBLIC_USE_MOCK_API=1`) to give me the rich fixture experience.
- **As an OSS deployer** running `apps/api` against a live PG, I want `BetterAuthProvider` wired automatically when my env has `ORCS_DATABASE_URL` + `ORCS_AUTH_SECRET`.
- **As a developer** booting the api without a DB just to hit `/health`, I want a clear log warning that auth is no-op and the server still starts.
- **As `summon`'s bootstrap step**, I want `POST /api/auth/sign-up/email` on the live api server to work because Better Auth's HTTP handler is mounted there.
- **As a web visitor**, I want the unauthenticated case to redirect to a sign-in page that posts email+password to the live api and lands me on `/` after success.

## Acceptance Criteria

- [ ] `apiClient()` returns `FetchApiClient` by default. `NEXT_PUBLIC_USE_MOCK_API=1` opts into `MockApiClient`. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:3001`.
- [ ] `apps/web/lib/session.ts` reads the session token from `document.cookie` (Better Auth's `better-auth.session_token`) AND `localStorage`, in that order, with a `setSessionToken` helper for the post-signin flow.
- [ ] `apps/web/middleware.ts` redirects requests for any non-auth, non-asset route to `/sign-in?next=<original>` when the Better Auth cookie is absent.
- [ ] `apps/web/app/(auth)/sign-in/page.tsx` renders an email + password form. On submit it POSTs `/api/auth/sign-in/email` against `NEXT_PUBLIC_API_URL` with `credentials: "include"`. On success it calls `router.push(next ?? "/")`.
- [ ] A "Sign out" affordance in the global header POSTs `/api/auth/sign-out` and clears `localStorage` token + redirects to `/sign-in`.
- [ ] `apps/api/src/index.ts` chooses `BetterAuthProvider` when `ORCS_DATABASE_URL` + `(ORCS_AUTH_SECRET|BETTER_AUTH_SECRET)` are present; logs a warning and falls back to `NoopAuthProvider` when either is missing. `ORCS_AUTH=noop` forces no-op explicitly.
- [ ] `apps/api/src/app.ts` accepts an optional `betterAuth` handle and mounts `auth.handler` at `ALL /api/auth/*` so Better Auth owns sign-up / sign-in / sign-out / session endpoints on the live api server.
- [ ] Existing 19+ web tests still pass — view tests get the mock via env var set in the vitest setup; `FetchApiClient` MSW tests already inject the client directly.
- [ ] New web tests cover (a) the sign-in form posting to the right URL with the right body and redirecting on success, (b) the middleware redirect for an unauthenticated request.
- [ ] `pnpm verify` green workspace-wide.
- [ ] All `ORCS_SKIP_*=1` skip flags continue to skip Docker-dependent suites unchanged.

## Dependencies

- `web-control-plane_20260502` (closed) — provides the web app shell and view tests.
- `api-real-fetch-client_20260502` (closed) — provides `FetchApiClient`.
- `better-auth_20260502` (closed) — provides `BetterAuthProvider` + `createBetterAuth`.
- `cli-summon_20260502` (closed) — consumer of `/api/auth/sign-up/email`.

## Out of Scope

- Multi-org switching UX. The active-org column already exists on sessions; the sign-in flow uses whatever the user's first membership is.
- Email verification, password reset, social providers. Better Auth ships these endpoints under `/api/auth/*`; this track does not surface UI for them.
- Server-side session validation in the Next.js middleware (full Better Auth `getSession` call). v0 only checks for the cookie's presence; the api still owns canonical validation. A follow-up track wires real session resolution on the edge.
- A polished sign-up page. Sign-up happens via `summon`'s bootstrap step or out-of-band; the web sign-in form is sign-in only.

## Technical Notes

- **Web env precedence**: `NEXT_PUBLIC_USE_MOCK_API` is checked first; only the literal string `"1"` triggers the mock. Anything else (including unset) takes the live path. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:3001`.
- **Vitest setup**: the web vitest setup file sets `process.env["NEXT_PUBLIC_USE_MOCK_API"] = "1"` before any test imports `apiClient()` so the existing 5 view tests continue to render against fixtures. The `fetch-api-client.test.ts` suite never goes through `apiClient()` — it constructs `FetchApiClient` directly with an injected `getToken` and an MSW server.
- **API env contract**:
  - `ORCS_DATABASE_URL` (postgres connection string) — required for auth.
  - `ORCS_AUTH_SECRET` (preferred) or `BETTER_AUTH_SECRET` (alias) — HMAC signing key for cookies.
  - `ORCS_API_BASE_URL` — public origin for Better Auth's `baseURL` (used in absolute callback URLs and CSRF). Defaults to `http://localhost:${PORT}`.
  - `ORCS_AUTH=noop` — opt out of BetterAuthProvider regardless of the other vars.
  - `WEB_ORIGIN` — already used for CORS; reused as the post-signin redirect target.
- **Mounting Better Auth's handler**: `auth.handler` is `(request: Request) => Promise<Response>`. We mount it via `app.all("/api/auth/*", (c) => auth.handler(c.req.raw))`. Hono's `c.req.raw` is the WHATWG `Request` Better Auth expects.
- **Cookie reading on the client**: Better Auth's session cookie is named `better-auth.session_token` (already exported as `SESSION_COOKIE_NAME` from `@orcs-to/auth`). The web app cannot import from `@orcs-to/auth` (that pulls in Drizzle), so the cookie name is hard-coded in `apps/web/lib/session.ts` with a TSDoc comment pointing at the auth package as the source of truth.
- **Middleware scope**: the Next middleware skips `/sign-in`, `/api/*`, `/_next/*`, and any path with a file extension (`.svg`, `.png`, etc.). The cookie check is presence-only; the api will reject expired tokens with a 401 the UI's `error.tsx` already handles.
- **Sign-out**: a tiny client component lives in the global header so any signed-in page exposes it. It POSTs to `${NEXT_PUBLIC_API_URL}/api/auth/sign-out` with `credentials: "include"`, clears the localStorage fallback token, and `router.push("/sign-in")`.
- **Backward compatibility for `summon`**: the bootstrap step already POSTs `${apiBaseUrl}/api/auth/sign-up/email`. Once Better Auth is mounted there, `summon` works without any cli changes.

## Definition of Done

A reviewer can:
1. Set `ORCS_DATABASE_URL` + `ORCS_AUTH_SECRET` and run `pnpm --filter @orcs-to/api dev` — the api boots with `BetterAuthProvider`. Hitting `POST /api/auth/sign-up/email` creates a user. `/me` returns the resolved session.
2. Run `pnpm --filter @orcs-to/web dev` — visiting `/` redirects to `/sign-in` because the cookie is missing. Submitting the form against the live api lands the user on `/`.
3. Set `NEXT_PUBLIC_USE_MOCK_API=1` and reload — fixtures render, no api call goes out.
4. Unset `ORCS_DATABASE_URL` and run the api again — boots with a warning that auth is no-op; `/health` still 200s.
5. Run `pnpm verify` — green.

---

_Generated by Conductor. Review and edit as needed._
