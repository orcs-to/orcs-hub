# Implementation Plan: `orcs summon` — one-command local stack

**Track ID:** cli-summon_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [ ] In progress

## Overview

Five phases. The work splits into: (1) track scaffolding + CLI dependency wiring, (2) preflight + browser + compose-generator library modules, (3) `summon`/`down`/`status` command implementations + program wiring, (4) Dockerfiles for `apps/web`, `apps/api`, `apps/worker`, (5) README quickstart + changeset + verify. TDD per `workflow.md` (`apps/cli`: tests required for command parsing + side-effect-free logic; the compose generator is tested via a snapshot, the docker-cli wrapper via a mock).

---

## Phase 1: Track scaffolding + CLI deps

### Tasks

- [x] Task 1.1: Create `conductor/tracks/cli-summon_20260502/{spec,plan,metadata,index}.md|json`
- [x] Task 1.2: Add `execa` 9.x, `open` 10.x, `js-yaml` 4.x, `picocolors` to `apps/cli/package.json`; add dev `@types/js-yaml`

### Verification

- [x] `pnpm install` succeeds with new deps; lockfile updated cleanly.
- [x] `pnpm --filter @orcs-to/orcs typecheck` clean.

---

## Phase 2: Library modules (preflight + compose + docker-cli + browser)

### Tasks

- [x] Task 2.1: `apps/cli/src/lib/preflight.ts` — `runPreflight()` returns `Result<PreflightOk, PreflightFailure>`; checks Docker reachable, Node ≥ 22, pnpm available; injectable `runner` for tests.
- [x] Task 2.2: `apps/cli/src/lib/compose.ts` — `buildOrcsCompose({ mode })` returns the compose object; `serializeCompose(doc)` renders YAML; constants for image tags + service names.
- [x] Task 2.3: `apps/cli/src/lib/docker-cli.ts` — `dockerCompose(args, opts)` thin wrapper around `execa`; `isDockerReachable()`; `composePs(file)` returns parsed health rows.
- [x] Task 2.4: `apps/cli/src/lib/browser.ts` — `openInBrowser(url)`; `isBrowserDisabled()` reads `CI` / `NO_BROWSER`.
- [x] Task 2.5: Tests: `compose.test.ts` (snapshot the YAML), `preflight.test.ts` (failure-shape assertions with mock runner), `browser.test.ts` (no-op when disabled).

### Verification

- [x] All new files <500 lines, named exports, kebab-case.
- [x] `pnpm --filter @orcs-to/orcs test` green.

---

## Phase 3: Commands (summon / down / status) + program wiring

### Tasks

- [x] Task 3.1: `apps/cli/src/commands/summon.ts` — orchestrates preflight → compose write → docker pull/build → docker up → wait-healthy → migrate → bootstrap user → open browser; supports `--yes`, `--no-browser`, `--file <path>`.
- [x] Task 3.2: `apps/cli/src/commands/down.ts` — `docker compose down` with optional `--volumes`.
- [x] Task 3.3: `apps/cli/src/commands/status.ts` — `composePs` + tabulate health.
- [x] Task 3.4: Update `apps/cli/src/program.ts` to register all three with proper option flags and descriptions.
- [x] Task 3.5: `apps/cli/src/lib/run-command.ts` — `runCommand(fn)` adapter that translates `Result` failures into colored stderr + exit code; used by every action handler.
- [x] Task 3.6: Tests: `program.test.ts` extended for new commands + flags; `summon.test.ts` for the dry-run path (mock docker-cli, mock fetch for signup, assert sequence).

### Verification

- [x] `pnpm --filter @orcs-to/orcs test` green.
- [x] Manual: `node apps/cli/dist/index.js --help` lists summon/down/status with descriptions and flags.

---

## Phase 4: Dockerfiles for web / api / worker

### Tasks

- [x] Task 4.1: `apps/web/Dockerfile` — multi-stage; build with pnpm + Next standalone output; runtime stage `node:22-alpine` running `node server.js` from `.next/standalone`.
- [x] Task 4.2: `apps/api/Dockerfile` — multi-stage; build via `pnpm --filter @orcs-to/api build`; runtime runs `node dist/index.js`.
- [x] Task 4.3: `apps/worker/Dockerfile` — multi-stage; build via `pnpm --filter @orcs-to/worker build`; runtime runs `node dist/index.js`.
- [x] Task 4.4: Add `.dockerignore` (workspace-level) excluding `node_modules`, `dist`, `.next`, `.turbo`, `.git`, test artifacts, env files, and conductor docs.

### Verification

- [x] `docker compose -f docker-compose.orcs.yml config` parses without error (executed via the CLI's `compose` build, smoke-tested in the `summon` test path).
- [x] No secrets committed in any Dockerfile.

---

## Phase 5: README + changeset + verify

### Tasks

- [x] Task 5.1: Update root `README.md` with a `## Quickstart` section pointing to `npx @orcs-to/orcs summon --yes`, including the local-build path note.
- [x] Task 5.2: Add `.changeset/cli-summon.md` (minor `@orcs-to/orcs`).
- [x] Task 5.3: Update track `metadata.json` to `verifying` then `closed`.
- [x] Task 5.4: Run `pnpm verify` workspace-wide.

### Verification

- [x] `pnpm verify` green.
- [x] Wave-1 e2e smoke (`mission-lifecycle-smoke_20260502`) still passes (no changes touched its area).

---
