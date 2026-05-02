---
"@orcs-to/auth": minor
"@orcs-to/db": patch
---

Ship `BetterAuthProvider` — the first real `AuthProvider` implementation.

`@orcs-to/auth`
- `BetterAuthProvider` class implementing `AuthProvider`. Wraps Better Auth (1.2.x) with the Drizzle PG adapter, persists sessions/users/accounts/verifications via `@orcs-to/db`, and resolves the active org via the `sessions.active_org_id` column with a memberships fallback.
- `createBetterAuth(deps)` factory that wires Better Auth's options (Drizzle adapter, `usePlural: true`, email/password auth, `session.additionalFields.activeOrgId`).
- `headersFromToken` / `tokenFromHeaders` helpers bridging the `AuthProvider.resolveSession(token)` shape and Better Auth's `Headers`-based runtime API.
- v0 `hasPermission` policy: owner/admin → all, member → read+write within scope, viewer → read only. Documented in TSDoc with a TODO pointing at the future `packages/policy` engine.
- Drops the no-op re-export from `@orcs-to/auth`'s public surface; `NoopAuthProvider` remains importable from `@orcs-to/core`.

`@orcs-to/db`
- Extends `users` with `email_verified` and `image` columns (Better Auth's user-model contract).
- Adds `sessions`, `accounts`, `verifications` tables in a new `schema/auth.ts` module with documented RLS rationale (auth tables are intentionally not under FORCE RLS — they are global identity tables).
- Adds Drizzle migration `0001_spotty_toad.sql` with the new tables, FKs, and column additions.
- Exposes `./package.json`, `./drizzle/*`, `./policies/*` subpath exports so consumer integration tests can resolve migration assets via `createRequire`.
