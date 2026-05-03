---
"@orcs-to/orcs": patch
---

`orcs summon` now optionally dispatches a tiny first-mission demo so a fresh user immediately sees the end-to-end mission lifecycle (mission → run engine → receipt) without writing any code.

`@orcs-to/orcs`
- New `--demo-mission` flag (and its inverse `--no-demo-mission`). Off by default; auto-on when `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` is set in the host environment unless `--no-demo-mission` is passed. With no agent key the helper prints a clear "set OPENROUTER_API_KEY or ANTHROPIC_API_KEY" hint instead of dispatching a doomed mission.
- After the existing summon sequence finishes, the helper signs in as the bootstrapped demo user, posts a small canned `Hello, orcs` mission via `POST /missions`, dispatches it via `POST /missions/:id/start`, polls every 2s for up to 60s printing status transitions (`draft → running → succeeded` / `failed`), and on success prints the receipt's plan, final answer, and total cost. The mission detail URL (`http://localhost:3000/missions/<id>`) is always surfaced.
- New CLI-internal `lib/api-client.ts` — minimal Result-typed fetch wrapper for `sign-in/email`, `POST /missions`, `POST /missions/:id/start`, `GET /missions/:id`, `GET /missions/:id/receipt`. Captures the Better Auth session cookie from `Set-Cookie` and replays it on every subsequent request. The CLI deliberately does not import `@orcs-to/web`'s client — the wrapper stays self-contained.
- The compose generator now forwards `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, and the optional `ORCS_OPENROUTER_MODEL` / `ORCS_OPENROUTER_HTTP_REFERER` / `ORCS_OPENROUTER_APP_NAME` from the host env into the worker container, and auto-derives `ORCS_AGENT_RUNTIME` (openrouter > claude-code > noop) so the worker actually uses the supplied key. Previously the worker was always booted in `noop` mode regardless of host env.
- Migration fix: `packages/db`'s `migrate.ts` reads `DATABASE_URL` while the api container ships with `ORCS_DATABASE_URL`. The migrate exec now passes `DATABASE_URL` via `docker compose exec -e` so a fresh `orcs summon` actually completes its migration step on first run.
- Bootstrap-user fix: the idempotency check now treats Better Auth's HTTP 400 + `USER_ALREADY_EXISTS` body as success (in addition to the previously-handled HTTP 422 / `already exist` body), so a re-run of `orcs summon` no longer errors on the second invocation.
