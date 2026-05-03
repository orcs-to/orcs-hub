# Specification: `orcs summon --demo-mission` — first-mission auto-dispatch

**Track ID:** summon-demo-mission_20260503
**Type:** Feature
**Created:** 2026-05-03
**Status:** Draft

## Summary

After `orcs summon --yes` finishes its current sequence (preflight → compose up → wait healthy → migrate → bootstrap demo user → open browser), optionally dispatch a small demo mission against the user's configured agent runtime so first-time users immediately see end-to-end value: mission CRUD → run engine → receipt.

A new `--demo-mission` flag (default OFF, opt-in via flag OR auto-on when `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` is set in the host environment) signs in as the demo user, posts a small "hello, orcs" mission, starts it, polls until terminal, and prints the result + the URL to the mission detail in the web UI.

While in-flight, fix three latent bugs in the existing summon flow that block the demo path:

1. `packages/db/src/migrate.ts` reads `DATABASE_URL` but the `api` container ships with `ORCS_DATABASE_URL`. Forward `DATABASE_URL=$ORCS_DATABASE_URL` to the migrate exec so a fresh `orcs summon` actually migrates instead of hard-failing.
2. `apps/cli/src/lib/compose.ts` does not forward `OPENROUTER_API_KEY` / `ANTHROPIC_API_KEY` / `ORCS_AGENT_RUNTIME` to the worker — even with a key in the host env, the worker boots in `noop` mode and the demo mission never produces a real answer. Auto-derive `ORCS_AGENT_RUNTIME` from the first key present and forward it to the worker.
3. `apps/cli/src/lib/bootstrap-user.ts` only treats HTTP 422 / `already.*exist` body as the "already exists" signal. Better Auth's actual response for a duplicate user is HTTP 400 / `USER_ALREADY_EXISTS` (or a 409 in newer versions). Broaden the idempotency check so a re-run of `orcs summon` does not error on the second invocation.

## Context

`apps/cli` already exposes `summon`/`down`/`status`. The summon flow ends at "open browser" — a fresh user lands on the web UI and has to hand-craft a mission to see anything happen. For the OSS launch we want one command to demonstrate the full mission lifecycle, _provided_ the user has supplied an agent API key. Without a key the worker is in `noop` mode and we should print a clear hint instead of running a doomed mission.

The api already exposes everything we need:
- `POST /api/auth/sign-in/email` (Better Auth) for the session cookie
- `POST /missions` (CreateMissionRequestSchema) — title, objective, context, constraints, definitionOfDone, riskLevel, budget, approvalPolicy
- `POST /missions/:id/start` — dispatch
- `GET /missions/:id` — poll for status transitions
- `GET /missions/:id/receipt` — final plan/finalAnswer/costs

The CLI keeps itself self-contained — no import of `@orcs-to/web`'s client. A small fetch wrapper (`apps/cli/src/lib/api-client.ts`) covers the five endpoints we touch.

## User Story

- **As a developer evaluating orcs**, I want `orcs summon --yes` (with `OPENROUTER_API_KEY` in my env) to also run a tiny demo mission so I see the end-to-end loop — mission → agent → receipt — without reading the docs.
- **As a developer without a model key**, I want `orcs summon --yes` to skip the demo and print a clear "set OPENROUTER_API_KEY or ANTHROPIC_API_KEY to actually run missions" hint, so I am not confused by a stuck `running` mission.
- **As an integrator wiring orcs into CI**, I want `--no-demo-mission` to skip the demo even when an API key is set, so I can stand up the stack without burning quota.

## Acceptance Criteria

- [ ] `orcs summon --yes --demo-mission` runs end-to-end: signs in as the demo user, creates the mission, dispatches it, polls every 2s for up to 60s, prints status transitions, and on success prints the plan/finalAnswer/costs from the receipt + the mission URL.
- [ ] `orcs summon --yes` (no flag, no API key) just sets up the stack as before.
- [ ] `orcs summon --yes` (no flag, with `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` set) auto-runs the demo unless `--no-demo-mission` is passed.
- [ ] `orcs summon --yes --demo-mission` against a stack with no API key prints the hint and exits cleanly (does not dispatch).
- [ ] On success the user sees `http://localhost:3000/missions/<id>` printed.
- [ ] On failure the user sees the engine error code + reason; exit code stays 0 (the stack is up; the demo failure is informational).
- [ ] The migrate fix unblocks first-run summon — the api container can now run migrations against the DB.
- [ ] The worker now receives `OPENROUTER_API_KEY` / `ANTHROPIC_API_KEY` / `ORCS_AGENT_RUNTIME` from the host env when set; the compose snapshot test pins this.
- [ ] The bootstrap-user check no longer fails on second `summon` invocation when Better Auth replies with 400 + `USER_ALREADY_EXISTS`.
- [ ] Tests: `api-client.test.ts` (fetch mocked, asserts URL/method/body/cookie capture), `demo-mission.test.ts` (full sequence with a mocked client, status-transition prints, no-key skip path), `program.test.ts` extended for the new flags, `summon.test.ts` extended for the demo step plumbing, `compose.test.ts` extended for the worker env forwarding.
- [ ] `.changeset/summon-demo-mission.md` patch for `@orcs-to/orcs`.
- [ ] `pnpm verify` green workspace-wide; wave-1 e2e smoke (`mission-lifecycle-smoke_20260502`) still passes.

## Dependencies

- `cli-summon_20260502` (closed) — owns the summon flow we are extending.
- `api-mission-routes_20260502` (closed) — provides the mission CRUD endpoints we call.
- `agent-openrouter-and-bootstrap_20260502` (closed) — defines the worker env contract we forward to.

This track stays in `apps/cli/` plus a one-line README touch-up; coordinator merges if `team-docs` also touches the Quickstart.

## Out of Scope

- **Streaming the agent's intermediate steps to the terminal.** v0 polls every 2s and prints status transitions only; the live event stream is a future SDK story.
- **A configurable demo mission template.** The mission is hard-coded — title, objective, budget — so the helper stays deterministic.
- **Re-using an existing mission.** Each invocation creates a fresh mission row (cheap; `idempotent` would require a key the user does not see).
- **Running the demo against a remote orcs deployment.** The CLI talks to `http://localhost:3001` only; remote-target is a future track.
- **Dispatching with `--no-browser` semantics.** `--demo-mission` is independent of `--no-browser`; both can be passed together.

## Technical Notes

- **Sign-in cookie capture.** Better Auth returns the session cookie via `Set-Cookie` on `POST /api/auth/sign-in/email`. We parse the first segment (`name=value`) before any `;` and replay it as a `Cookie:` header on subsequent requests. No persistence — the helper is one-shot.
- **Polling.** 2s interval, 60s ceiling (30 attempts max). Terminal states: `succeeded`, `failed`, `cancelled`. Print only state _changes_, not every poll.
- **API key detection.** `process.env.OPENROUTER_API_KEY` wins over `ANTHROPIC_API_KEY` (matches worker priority). Empty-string is treated as unset.
- **Auto-on logic.** `--demo-mission` opt-in OR (key present AND `--no-demo-mission` not passed) → run. `--no-demo-mission` always wins.
- **No default exports**, kebab-case filenames, named exports, `.js` import extensions, Result types where appropriate.
- **Compose env passthrough.** Forward only the keys we actually need, not the whole host env. Worker receives a stable env block: `ORCS_AGENT_RUNTIME` (derived), `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, optional `ORCS_OPENROUTER_MODEL` / `ORCS_OPENROUTER_HTTP_REFERER` / `ORCS_OPENROUTER_APP_NAME`.
- **Migrate fix.** Pass `DATABASE_URL=$ORCS_DATABASE_URL` to `docker compose exec` via `-e` flags; do not modify `packages/db`.
- **Bootstrap-user fix.** Treat status 400/409/422 _and_ a body matching `/already|user.exists|exist/i` as success; widen the regex to cover `USER_ALREADY_EXISTS`.
- **No new CLI dependencies** — global `fetch` is available on Node 22.

## Definition of Done

A reviewer can:
1. Pull the branch, run `pnpm install && pnpm verify` and see green.
2. Export `OPENROUTER_API_KEY=...` and run `pnpm --filter @orcs-to/orcs build && node apps/cli/dist/index.js summon --yes` — the stack comes up, the demo mission runs, and the receipt prints in the terminal.
3. `unset OPENROUTER_API_KEY ANTHROPIC_API_KEY && node apps/cli/dist/index.js summon --yes` — the stack still comes up; the helper prints the "set a key" hint and exits 0.
4. Read `apps/cli/src/lib/demo-mission.ts` and follow the full mission lifecycle without referring to the api code.

---

_Generated by Conductor. Review and edit as needed._
