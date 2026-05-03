---
"@orcs-to/web": minor
"@orcs-to/api": minor
---

Flip the production defaults for the orcs OSS release.

`@orcs-to/web`
- `apiClient()` now returns `FetchApiClient` by default; the in-memory `MockApiClient` is opt-in via `NEXT_PUBLIC_USE_MOCK_API=1`. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:3001`.
- `getSessionToken()` reads the Better Auth `better-auth.session_token` cookie first, then falls back to `localStorage` so legacy bearer-token call sites keep working.
- New `apps/web/middleware.ts` redirects unauthenticated requests for any non-auth, non-asset route to `/sign-in?next=<original>` based on the presence of the session cookie.
- New `apps/web/app/(auth)/sign-in/page.tsx` + `SignInForm` client component: email + password form posting to `${NEXT_PUBLIC_API_URL}/api/auth/sign-in/email` with `credentials: "include"`. Bounces back to the `next` param on success.
- New `SignOutButton` mounted in the global header POSTs `${NEXT_PUBLIC_API_URL}/api/auth/sign-out`, clears localStorage, redirects to `/sign-in`.
- Vitest setup pins `NEXT_PUBLIC_USE_MOCK_API=1` so existing view tests keep rendering against fixtures.

`@orcs-to/api`
- `apps/api/src/index.ts` defaults to `BetterAuthProvider` when `ORCS_DATABASE_URL` and (`ORCS_AUTH_SECRET` | `BETTER_AUTH_SECRET`) are present. Falls back to `NoopAuthProvider` with a clear warning when either is missing so `/health` smoke checks still work without a DB. `ORCS_AUTH=noop` opts out explicitly.
- `BuildAppInput` accepts an optional `betterAuthHandler`. When provided, it is mounted at `ALL /api/auth/*` so Better Auth's sign-up / sign-in / sign-out / session endpoints live on the same Hono app — `summon`'s bootstrap-user POST and the new web sign-in flow target this server directly.
- `ORCS_API_BASE_URL` env var configures Better Auth's `baseURL`; defaults to `http://localhost:${PORT}`.
