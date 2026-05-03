# Implementation Plan: Production Defaults

**Track ID:** production-defaults_20260503
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-03
**Status:** [~] In Progress

## Overview

Five phases. We flip the web client default first (smallest blast radius — only the env-derived branch in `apiClient()`), then teach `apps/web/lib/session.ts` about the Better Auth cookie. Phase 3 adds the sign-in page + middleware so unauthenticated traffic has somewhere to land. Phase 4 swaps the api default to `BetterAuthProvider` with env-driven fallback and mounts Better Auth's HTTP handler. Phase 5 adds the new tests + changeset.

---

## Phase 1: Web — flip apiClient + session cookie support

### Tasks

- [ ] Task 1.1: Flip `apiClient()` polarity in `apps/web/lib/api.ts` — `MockApiClient` is returned only when `NEXT_PUBLIC_USE_MOCK_API === "1"`. Default API URL `http://localhost:3001` if `NEXT_PUBLIC_API_URL` unset. Update the TSDoc and the existing `__resetApiClient` helper unchanged.
- [ ] Task 1.2: Update `apps/web/__tests__/setup.ts` to set `process.env["NEXT_PUBLIC_USE_MOCK_API"] = "1"` before each test so the existing 5 view tests still hit the mock.
- [ ] Task 1.3: Add cookie reading to `apps/web/lib/session.ts` — `getSessionToken()` now reads `document.cookie` for `better-auth.session_token` first, then falls back to localStorage. `setSessionToken(token)` writes to localStorage as the persistence path the cookie cannot manage from JS (cookie is HttpOnly).
- [ ] Task 1.4: `pnpm --filter @orcs-to/web test` — green (5 view + 13 fetch-api-client tests = 18 unchanged).

### Verification

- [ ] `pnpm --filter @orcs-to/web typecheck` succeeds.
- [ ] `pnpm --filter @orcs-to/web test` succeeds.

---

## Phase 2: Web — sign-in page + middleware + sign-out

### Tasks

- [ ] Task 2.1: Add `apps/web/middleware.ts` that redirects unauthenticated requests (no `better-auth.session_token` cookie) to `/sign-in?next=<encoded-path>`. Skip `/sign-in`, `/_next/*`, `/api/*`, and asset paths.
- [ ] Task 2.2: Create `apps/web/app/(auth)/layout.tsx` — minimal centered layout for the auth route group.
- [ ] Task 2.3: Create `apps/web/app/(auth)/sign-in/page.tsx` — server component shell rendering the client form.
- [ ] Task 2.4: Create `apps/web/components/sign-in-form.tsx` — `"use client"` form posting to `${NEXT_PUBLIC_API_URL}/api/auth/sign-in/email`. On success: `router.push(next ?? "/")`. On failure: surface a stable error message.
- [ ] Task 2.5: Create `apps/web/components/sign-out-button.tsx` — client button that POSTs `${NEXT_PUBLIC_API_URL}/api/auth/sign-out`, clears the localStorage token, redirects to `/sign-in`.
- [ ] Task 2.6: Mount the sign-out button in `apps/web/app/layout.tsx`'s header.

### Verification

- [ ] `pnpm --filter @orcs-to/web typecheck` succeeds.
- [ ] Manual: load `/` without a cookie → redirected to `/sign-in?next=%2F`.

---

## Phase 3: API — default to BetterAuthProvider + mount Better Auth HTTP routes

### Tasks

- [ ] Task 3.1: Extend `apps/api/src/app.ts`'s `BuildAppInput` with optional `betterAuthHandler?: (req: Request) => Promise<Response>`. Mount via `app.all("/api/auth/*", (c) => handler(c.req.raw))` when provided.
- [ ] Task 3.2: Update `apps/api/src/index.ts` to read `ORCS_DATABASE_URL`, `ORCS_AUTH_SECRET` (or `BETTER_AUTH_SECRET`), `ORCS_AUTH`. When env is sufficient and `ORCS_AUTH !== "noop"`: build the OrcsDb client, build a Better Auth instance via `createBetterAuth`, build a `BetterAuthProvider`, pass `auth.handler` to `buildApp`. Otherwise: log a clear warning and fall back to `NoopAuthProvider`.
- [ ] Task 3.3: Document the env contract at the top of `apps/api/src/index.ts` so the file is self-explanatory.
- [ ] Task 3.4: Add `@orcs-to/db` dep already present (verify) — no new deps needed; `@orcs-to/auth` already in.

### Verification

- [ ] `pnpm --filter @orcs-to/api typecheck` succeeds.
- [ ] `pnpm --filter @orcs-to/api test` green (existing tests unchanged; they pass `authProvider` directly).

---

## Phase 4: New tests

### Tasks

- [ ] Task 4.1: `apps/web/__tests__/sign-in-form.test.tsx` — render the form, fill email + password, submit. Assert `fetch` called with `${NEXT_PUBLIC_API_URL}/api/auth/sign-in/email`, `credentials: "include"`, JSON body. On 200, assert `router.push` called with `"/"` (or the `next` query param when present). On 401, assert error message rendered.
- [ ] Task 4.2: `apps/web/__tests__/middleware.test.ts` — exercise the middleware function with a `NextRequest` lacking the cookie → assert it returns a redirect to `/sign-in`. With the cookie set → assert it returns `NextResponse.next()` (no redirect).

### Verification

- [ ] `pnpm --filter @orcs-to/web test` green (18 prior + 2 new test files = 20+ tests).

---

## Phase 5: Track docs + changeset

### Tasks

- [ ] Task 5.1: Write `.changeset/production-defaults.md` covering `@orcs-to/web` (minor — flipped default + sign-in flow + middleware) and `@orcs-to/api` (minor — default BetterAuthProvider + mounted Better Auth handler).
- [ ] Task 5.2: Write `conductor/tracks/production-defaults_20260503/index.md` per repo convention.
- [ ] Task 5.3: Update `conductor/tracks/production-defaults_20260503/metadata.json` after each commit.
- [ ] Task 5.4: Run `pnpm verify` workspace-wide — green.

### Verification

- [ ] `pnpm verify` green.

---

_Generated by Conductor. Edit as the work progresses._
