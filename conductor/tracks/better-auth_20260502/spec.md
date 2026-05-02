# Specification: Better Auth Wiring (AuthProvider Implementation)

**Track ID:** better-auth_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Ship the first real `AuthProvider` implementation: a `BetterAuthProvider` class backed by Better Auth, persisting `users`, `sessions`, `accounts`, and `verifications` through `@orcs-to/db`. Wire an `apps/api` middleware that gates routes via session resolution, and prove it end-to-end with a testcontainers-based integration test.

## Context

The repo skeleton (`repo-skeleton_20260502`) shipped the eight sacred provider interfaces and a no-op `NoopAuthProvider`. Every later track that touches authenticated mission lifecycle (mission creation, checkpoint approval, receipt review) needs a real session. This track replaces the no-op re-export in `@orcs-to/auth` with a working Better Auth wiring so subsequent tracks can rely on `resolveSession`, `listMemberships`, and `hasPermission` against a real database.

The `tech-stack.md` Auth section commits us to **Better Auth in OSS, plus a WorkOS adapter for enterprise SSO later**. This track ships the OSS half. The WorkOS adapter is out of scope.

## User Story

- **As an orcs operator**, I want sessions issued by Better Auth (email/password sign-up, sign-in, sign-out) to be resolvable through `AuthProvider.resolveSession`, so the API can gate routes on a single tenancy-aware session abstraction.
- **As an API route author**, I want a `requireSession` middleware that produces a typed `Session` on the Hono context, so I can write protected routes without re-implementing token parsing or membership lookups.
- **As an orcs maintainer**, I want the Better Auth tables to live alongside the existing `users`/`organizations`/`memberships` schema with a deliberate RLS posture, so we never silently bypass tenancy.

## Acceptance Criteria

- [ ] `BetterAuthProvider` class implements `AuthProvider` and passes `runAuthProviderContract(() => new BetterAuthProvider(deps))`.
- [ ] Better Auth wired with the Drizzle PG adapter, targeting our existing `users` table (extended with `email_verified` and `image`) plus three new auth tables: `sessions`, `accounts`, `verifications`. New tables live in `packages/db/src/schema/auth.ts` and a fresh Drizzle migration.
- [ ] `resolveSession` validates the session token via Better Auth, returns `Session` with `userId`, `orgId`, and `expiresAt`. The "active org" comes from a `active_org_id` column on `sessions` (added via Better Auth's `session.additionalFields`); `BetterAuthProvider` falls back to the user's first membership if unset.
- [ ] `listMemberships` reads from the existing `memberships` table; values are returned as `readonly Membership[]`.
- [ ] `hasPermission` is the documented v0 coarse policy: owner/admin → all; member → read+write within scope; viewer → read only. TSDoc records the policy and TODO for a real RBAC engine track.
- [ ] `apps/api` gains a `requireSession` middleware that calls `BetterAuthProvider.resolveSession` and stores the resolved session on `c.var`. One protected example route under `/me` returns the resolved user.
- [ ] Integration test: boots ephemeral PG via testcontainers (reusing `@orcs-to/db`'s setup pattern), applies migrations, signs up a user via Better Auth, signs them in, resolves the session, asserts membership listing. Skipped via `ORCS_SKIP_AUTH_INTEGRATION=1`.
- [ ] `pnpm verify` green workspace-wide.

## Dependencies

- `repo-skeleton_20260502` (closed) — provides `AuthProvider` interface, contract suite, and DB schema scaffolding.

## Out of Scope

- WorkOS / SAML / OIDC / SCIM SSO adapter — separate track.
- Real RBAC engine. v0 ships a coarse role-based check; a follow-up track introduces capability-based policy with a `policy/` engine.
- Multi-org switching UX — the active-org column exists on sessions; UX/API for switching it lands later.
- Password reset / email verification flows. Better Auth ships these endpoints; we surface the routes via Better Auth's handler but do not test them in this track.
- API surface for organization create / invite / accept. The migration adds the auth tables only; org-management endpoints land with the missions API track.

## Technical Notes

- **Better Auth version**: `1.2.x` (tested against `1.2.12`). Versions 1.5+ require `drizzle-orm@^0.45` and `zod@^4`; we are on `drizzle-orm@0.38.3` and `zod@3.24.1`. We pin to 1.2.x to avoid a forced upgrade in this track.
- **Drizzle adapter import**: `better-auth/adapters/drizzle` (`drizzleAdapter(db, { provider: "pg", schema, usePlural: true })`).
- **`usePlural: true`** so Better Auth's model `user` resolves to our `users` table, `session` → `sessions`, `account` → `accounts`, `verification` → `verifications`. Aligns with the existing `users`/`organizations`/`memberships` plural convention.
- **Session active-org column**: `sessions.active_org_id text` declared as a Better Auth `session.additionalFields` entry so Better Auth writes/reads it transparently.
- **RLS posture for auth tables**: `users`, `sessions`, `accounts`, `verifications` are **not** under FORCE RLS. They are global identity tables (a session is a user-scoped artifact, not an org-scoped one) and Better Auth's adapter does not run inside `withTenant`. The first time a session is resolved we look up memberships *outside* RLS as well, since `memberships` is the source of truth for which orgs the user can act in. After resolution the API switches into `withTenant` for org-scoped reads. This is documented in TSDoc on the schema file and on `BetterAuthProvider.resolveSession`.
- **`hasPermission` v0 policy** (documented in TSDoc):
  - `owner`, `admin` → allowed for any action/resource within the org.
  - `member` → allowed for `read`, `write` within the org.
  - `viewer` → allowed for `read` only.
  - No org match → denied.
  - TODO: replace with a `policy/` package once the policy engine lands.
- **Token transport**: Better Auth uses cookies by default. The `AuthProvider.resolveSession` interface receives a token string; in HTTP handlers we extract `headers` and pass to Better Auth's `auth.api.getSession({ headers })`. The middleware reads `Cookie` and `Authorization` headers and constructs the `Headers` object.
- **AbortSignal**: piped into all DB calls inside `resolveSession`/`listMemberships`/`hasPermission`. Better Auth's API does not accept AbortSignal directly in 1.2.x; we wrap with `Promise.race(signal_aborted, op)` so a cancelled mission does not hang the resolver.
- **Test isolation**: integration test starts a fresh testcontainers PG, applies the same migrations + RLS SQL the production migration applier uses, then calls Better Auth's `signUpEmail` / `signInEmail` server-side via `auth.api.*` to keep the test self-contained.

## Definition of Done

A reviewer can:
1. Run `pnpm verify` on a fresh clone — green.
2. Run `pnpm --filter @orcs-to/auth test` — integration test passes against testcontainers PG.
3. Read `packages/auth/src/better-auth-provider.ts` and understand the policy + tenancy story without leaving the file.
4. Use `BetterAuthProvider` from `apps/api`'s `requireSession` middleware to gate a route.

---

_Generated by Conductor. Review and edit as needed._
