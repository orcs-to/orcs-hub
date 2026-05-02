---
"@orcs-to/web": patch
---

Replace the `FetchApiClient` stub with a real HTTP client that talks to `apps/api`. Adds CORS to the API, a `getSessionToken()` placeholder reading from `localStorage`, and global Next.js loading + error boundaries. Defaults still favor the `MockApiClient` so `pnpm dev` keeps booting standalone.
