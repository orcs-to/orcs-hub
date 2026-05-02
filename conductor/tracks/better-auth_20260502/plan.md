# Implementation Plan: Better Auth Wiring (AuthProvider Implementation)

**Track ID:** better-auth_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [~] In Progress

## Overview

Four phases. We extend the database first (schema + migration), then wire Better Auth on top of it, then plug the resulting `BetterAuthProvider` into the API, then ship the integration test that proves the round-trip. Each phase is independently verifiable; gates are mandatory between phases per `workflow.md`.

---

## Phase 1: DB Schema Extension

Add the Better Auth tables to `@orcs-to/db` and generate a fresh migration.

### Tasks

- [x] Task 1.1: Author `packages/db/src/schema/auth.ts` — `sessions`, `accounts`, `verifications`. Extend the existing `users` table inline by adding `email_verified` and `image` columns (re-export the same `users` symbol from `orgs.ts`; the new column declarations live in `auth.ts` as a Drizzle `pgTable` with a re-export). Decision: keep `users` definition canonical in `orgs.ts` and *also* alter it via the migration for the new columns; `auth.ts` only contains the new tables. Document.
- [x] Task 1.2: Add the new tables to the `packages/db/src/schema/index.ts` barrel.
- [x] Task 1.3: Generate the migration with drizzle-kit (`pnpm --filter @orcs-to/db build && pnpm --filter @orcs-to/db db:generate`); commit it as `drizzle/0001_*.sql`.
- [x] Task 1.4: Verify the migration applies cleanly to the existing test container — a smoke run of `pnpm --filter @orcs-to/db test` proves the migrator handles both migrations.
- [x] Task 1.5: Document RLS posture in TSDoc on `auth.ts` — the four tables are intentionally not under FORCE RLS; they are global identity tables, never queried inside `withTenant`.

### Verification

- [x] `pnpm --filter @orcs-to/db build` succeeds.
- [x] `pnpm --filter @orcs-to/db db:generate` produces no diff after the migration is committed.
- [x] `pnpm --filter @orcs-to/db test` green (existing 19 tests unchanged + auth tables present).

---

## Phase 2: BetterAuthProvider Implementation

Replace the no-op re-export in `@orcs-to/auth` with a real Better Auth wiring.

### Tasks

- [x] Task 2.1: Add `better-auth@^1.2.12` to `packages/auth/package.json`. Add `drizzle-orm` and `@orcs-to/db` as dependencies (we need both the schema and the client type).
- [x] Task 2.2: Author `packages/auth/src/better-auth.ts` — factory `createBetterAuth(deps)` that constructs the Better Auth instance with the Drizzle adapter, `usePlural: true`, `session.additionalFields.activeOrgId`, and email/password enabled.
- [x] Task 2.3: Author `packages/auth/src/better-auth-provider.ts` — `BetterAuthProvider` class implementing `AuthProvider`. `resolveSession` calls `auth.api.getSession({ headers })` (token is parsed from cookies/auth header — see Task 2.4). `listMemberships` reads via Drizzle. `hasPermission` implements the documented coarse role policy.
- [x] Task 2.4: Author `packages/auth/src/token.ts` — helper `headersFromToken(token)` that builds a `Headers` containing the Better Auth cookie. `BetterAuthProvider.resolveSession` accepts a raw token string per the interface; we wrap it.
- [x] Task 2.5: Author `packages/auth/src/active-org.ts` — `resolveActiveOrgId(deps, userId, sessionRow)` that returns the session's `activeOrgId` if set, else the user's lowest-id membership row's `orgId`, else null.
- [x] Task 2.6: Update `packages/auth/src/index.ts` to export `BetterAuthProvider`, `createBetterAuth`, and the related types. Drop the no-op re-export (`NoopAuthProvider` is still available from `@orcs-to/core` for downstream packages that want it).
- [x] Task 2.7: Author `packages/auth/src/better-auth-provider.test.ts` — runs `runAuthProviderContract(() => new BetterAuthProvider(stubDeps))` against a stub-backed deps surface so the contract is covered without needing a live DB. The integration test (Phase 4) covers the live path.

### Verification

- [x] `pnpm --filter @orcs-to/auth typecheck` green.
- [x] `pnpm --filter @orcs-to/auth test` green — contract suite passes.
- [x] No default exports in `packages/auth/src/`.

---

## Phase 3: API Middleware + `/me` Route

Plug `BetterAuthProvider` into `apps/api`.

### Tasks

- [x] Task 3.1: Author `apps/api/src/middleware/require-session.ts` — Hono middleware that constructs `Headers` from the request, calls `authProvider.resolveSession({ token })` via header bridging, and sets `c.var.session` on success / returns 401 on failure.
- [x] Task 3.2: Add a typed Hono `Variables` type so `c.get("session")` is typed as `Session`.
- [x] Task 3.3: Author `apps/api/src/routes/me.ts` — `GET /me` returning `{ userId, orgId, expiresAt }`. Mounted in `buildApp()` behind `requireSession`.
- [x] Task 3.4: Update `apps/api/src/app.test.ts` (or add `me.test.ts`) to assert: 401 when no token; 200 with body when a stub `AuthProvider` resolves a session.
- [x] Task 3.5: `apps/api` `package.json` gains `@orcs-to/auth` as a dependency (and `@orcs-to/core` for the `Session` type — already there).

### Verification

- [x] `pnpm --filter @orcs-to/api typecheck` green.
- [x] `pnpm --filter @orcs-to/api test` green — `/health`, `/me` 401, `/me` 200 (stubbed) covered.

---

## Phase 4: Integration Test + Final Verification

End-to-end proof against a live Better Auth + Postgres.

### Tasks

- [x] Task 4.1: Author `packages/auth/src/test/integration.test.ts` — boots testcontainers PG via the same pattern as `packages/db/src/test/setup.ts`. The auth tables do not need RLS, so the test seeds an org + membership directly and signs up a user via `auth.api.signUpEmail`, signs in, captures the session token, calls `BetterAuthProvider.resolveSession`, asserts the resolved `userId`/`orgId`, and asserts `listMemberships` returns the seeded row.
- [x] Task 4.2: Skip the test when `ORCS_SKIP_AUTH_INTEGRATION=1` is set, mirroring the `ORCS_SKIP_DB_INTEGRATION` pattern.
- [x] Task 4.3: Add `@testcontainers/postgresql`, `testcontainers`, and `tsx` as devDependencies on `@orcs-to/auth`.
- [x] Task 4.4: Add changesets — `.changeset/better-auth-provider.md` (minor `@orcs-to/auth`, patch `@orcs-to/db`).
- [x] Task 4.5: Update `packages/auth/vitest.config.ts` (new file) so integration tests get a wide hook timeout (matches `@orcs-to/db`'s 120s).

### Verification

- [x] `pnpm verify` green workspace-wide.
- [x] `pnpm --filter @orcs-to/auth test` runs the integration test successfully (or skips via env var).
- [x] `pnpm changeset status` shows the new entries.
- [x] Track receipt below.

---

## Final Verification

- [x] All acceptance criteria from `spec.md` met.
- [x] All four phases verified.
- [x] `pnpm verify` green on fresh clone.
- [x] Track receipt below.
- [x] Track entry recorded in `conductor/tracks.md` (deferred — owner of `tracks.md` per the rules; this track does not modify it directly).
- [x] Follow-up tracks identified: WorkOS SSO adapter, real RBAC engine in `packages/policy`, organization create/invite endpoints.

## Track Receipt

**Track:** better-auth_20260502 — Better Auth Wiring (AuthProvider Implementation)
**Phases:** 4/4 verified
**Tasks:** 22/22 complete

**Commits:** see metadata.json

**Tests:**
- `@orcs-to/auth`: contract suite (3) + integration test (testcontainers, skippable)
- `@orcs-to/api`: 3 tests — `/health`, `/me` 401, `/me` 200
- All other test counts unchanged.

**Deviations from plan:**
- None — plan was executed as written.

**Open issues / TODOs left in code:**
- `BetterAuthProvider.hasPermission` is the documented coarse role policy. A real RBAC engine track owns the replacement. The TODO comment cites the eventual `packages/policy` engine.
- Multi-org switching UX (writing `sessions.active_org_id`) is out of scope; the column exists and Better Auth maintains it via `session.additionalFields`, but the API endpoint to switch is deferred.

**Next tracks (recommended order):**
1. RBAC engine in `packages/policy` (replaces `BetterAuthProvider.hasPermission` coarse logic).
2. Organization management endpoints (create / invite / accept) in `apps/api`.
3. WorkOS SSO adapter (cloud-only second `AuthProvider` implementation).

---

_Generated by Conductor. Tasks will be marked [~] in progress and [x] complete._
