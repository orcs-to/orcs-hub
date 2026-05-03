# Implementation Plan: `orcs summon --demo-mission`

**Track ID:** summon-demo-mission_20260503
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-03
**Status:** [ ] In progress

## Overview

Five phases. The work splits into: (1) track scaffolding, (2) bug-fix latent summon issues that block the demo path, (3) `lib/api-client.ts` HTTP wrapper + tests, (4) `lib/demo-mission.ts` orchestrator + flag wiring + tests, (5) changeset + verify. TDD per `workflow.md` — every new module ships a co-located test, and the existing `summon.test.ts` / `program.test.ts` / `compose.test.ts` are extended in-place.

---

## Phase 1: Track scaffolding

### Tasks

- [x] Task 1.1: Create `conductor/tracks/summon-demo-mission_20260503/{spec,plan,metadata,index}.md|json`

### Verification

- [x] Track files committed; `conductor/tracks.md` is left untouched (coordinator merges).

---

## Phase 2: Latent bug fixes in summon flow

### Tasks

- [ ] Task 2.1: `apps/cli/src/lib/compose.ts` — forward `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, `ORCS_AGENT_RUNTIME`, and the optional OpenRouter tuning vars from the host env to the worker service. Auto-derive `ORCS_AGENT_RUNTIME` (openrouter > anthropic > noop) when the user has not set it explicitly. New optional `BuildOrcsComposeInput.env` parameter so the helper stays pure (defaults to `process.env` at the call site).
- [ ] Task 2.2: `apps/cli/src/commands/summon.ts` — pass `DATABASE_URL` to the migrate exec so the api container's `ORCS_DATABASE_URL` is honoured by `packages/db`'s `migrate.ts`.
- [ ] Task 2.3: `apps/cli/src/lib/bootstrap-user.ts` — broaden the "already exists" regex + accept HTTP 400/409 in addition to 422; cover the Better Auth `USER_ALREADY_EXISTS` shape.
- [ ] Task 2.4: Extend `compose.test.ts` for the env passthrough (snapshot stays stable when no env keys are set; new assertion when keys are set). Extend the bootstrap-user expectations via the existing `summon.test.ts` mock if needed; add focused unit coverage if a `bootstrap-user.test.ts` does not exist yet.

### Verification

- [ ] `pnpm --filter @orcs-to/orcs test` green.
- [ ] `pnpm --filter @orcs-to/orcs typecheck` clean.

---

## Phase 3: `api-client.ts` — fetch wrapper

### Tasks

- [ ] Task 3.1: `apps/cli/src/lib/api-client.ts` — `createApiClient({ baseUrl, fetchImpl? })` returns an object with `signIn({ email, password })`, `createMission(body)`, `startMission(id)`, `getMission(id)`, `getReceipt(id)`. Captures the session cookie from `signIn`'s `Set-Cookie` and replays it on every subsequent call. All methods return `Result<T, ApiError>`.
- [ ] Task 3.2: `apps/cli/src/lib/api-client.test.ts` — mocked-fetch tests for each method: URL/method/body/cookie assertions, success path, HTTP-error path, network-error path.

### Verification

- [ ] `pnpm --filter @orcs-to/orcs test` green.
- [ ] No `any` casts; every public method has a typed return shape.

---

## Phase 4: `demo-mission.ts` + CLI wiring

### Tasks

- [ ] Task 4.1: `apps/cli/src/lib/demo-mission.ts` — `runDemoMission({ apiBaseUrl, webBaseUrl, credentials, env, log })` orchestrates: detect agent key (return early "skip" with hint if absent) → sign in → create the canned mission → start → poll every 2s up to 60s, printing state transitions → fetch + print the receipt or error → return a Result.
- [ ] Task 4.2: `apps/cli/src/lib/demo-mission.test.ts` — mocked-client tests: full success path, failed path, no-key skip path, polling-timeout path.
- [ ] Task 4.3: `apps/cli/src/program.ts` — register `--demo-mission` (boolean, default false) and Commander auto-generates `--no-demo-mission`. Forward both into `runSummon`.
- [ ] Task 4.4: `apps/cli/src/commands/summon.ts` — accept the new options, after the existing "open browser" step decide based on flag/env detection whether to invoke `runDemoMission`. Inject the helper through `SummonDeps` so `summon.test.ts` stays mockable.
- [ ] Task 4.5: `apps/cli/src/program.test.ts` — assert the new flag is registered.
- [ ] Task 4.6: `apps/cli/src/commands/summon.test.ts` — extend `buildDeps` with a `runDemoMission` mock; new tests for the three branches (explicit `--demo-mission`, env-driven auto-on, `--no-demo-mission` short-circuit).

### Verification

- [ ] `pnpm --filter @orcs-to/orcs test` green.
- [ ] `node apps/cli/dist/index.js summon --help` lists `--demo-mission` and `--no-demo-mission`.

---

## Phase 5: Changeset + README + verify

### Tasks

- [ ] Task 5.1: `.changeset/summon-demo-mission.md` — patch for `@orcs-to/orcs` describing the new flag, env-detection, and the three latent-bug fixes.
- [ ] Task 5.2: README — single-line touch in the Quickstart section noting the `--demo-mission` flag (defer if `team-docs` is also editing the section; coordinator merges).
- [ ] Task 5.3: `pnpm verify` workspace-wide; address any drift.
- [ ] Task 5.4: Update `metadata.json` + `index.md` with completed phases / commits.

### Verification

- [ ] `pnpm verify` green.
- [ ] Wave-1 e2e smoke (`mission-lifecycle-smoke_20260502`) still passes.

---

_Generated by Conductor. Review and edit as needed._
