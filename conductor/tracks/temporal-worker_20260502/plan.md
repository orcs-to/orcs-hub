# Implementation Plan: Temporal-backed RunEngine in apps/worker

**Track ID:** temporal-worker_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [ ] In progress

## Overview

Four phases. The work splits naturally into: (1) infrastructure + dependencies, (2) the workflow + activities, (3) the engine class that wraps the Temporal client, (4) integration testing + Compose orchestration. TDD per `workflow.md`: contract tests for the engine are required; activity-level unit tests where logic is non-trivial; an integration test against the live dev server gated behind `ORCS_SKIP_TEMPORAL_INTEGRATION=1`.

---

## Phase 1: Dependencies + Compose

Wire in the Temporal SDK packages and stand up the dev server in Docker Compose.

### Tasks

- [x] Task 1.1: Add `@temporalio/client`, `@temporalio/worker`, `@temporalio/workflow`, `@temporalio/activity`, `@temporalio/testing` to `apps/worker/package.json`
- [x] Task 1.2: Author `docker-compose.temporal.yml` at repo root using `temporalio/auto-setup` (Postgres-backed; ports 7233 gRPC, 8233 UI)
- [x] Task 1.3: Run `pnpm install` and verify the lockfile updates cleanly

### Verification

- [x] `pnpm install` succeeds with the new deps
- [x] `docker compose -f docker-compose.temporal.yml config` parses without error

---

## Phase 2: Workflow + Activities

Implement `missionWorkflow` and the activity surface. This is where the lifecycle (`start → plan → allocate sandbox → run agent → checkpoint → resume → produce receipt → close`) becomes code.

### Tasks

- [x] Task 2.1: `apps/worker/src/activities.ts` — `allocateSandbox`, `dispatchAgent`, `enforceBudget`, `recordCheckpoint`, `produceReceipt`, `persistRunStatus` with explicit input/output types and TODOs linking to the owning track for the no-op-backed ones
- [x] Task 2.2: `apps/worker/src/workflows.ts` — `missionWorkflow(input: MissionWorkflowInput): Promise<MissionWorkflowOutput>` orchestrating the lifecycle; defines the `approval-received` signal and the `cancel-requested` signal
- [x] Task 2.3: Workflow types module so client + workflow share input/output shapes without importing workflow code from the client
- [x] Task 2.4: Unit tests for `persistRunStatus` activity (mocked DB) verifying the `mission_runs` insert/update sequence

### Verification

- [x] Workflow file does not import any Node built-in or `@temporalio/client` (Temporal sandbox compatibility)
- [x] Activity tests pass under `vitest`

---

## Phase 3: TemporalRunEngine class + worker bootstrap

Wire the engine class behind the `RunEngine` interface and the worker entrypoint that registers workflow + activities.

### Tasks

- [x] Task 3.1: `apps/worker/src/temporal-run-engine.ts` — `TemporalRunEngine` class implementing `RunEngine`; constructor takes `Connection` (or factory) + namespace + task queue + db deps for activity injection
- [x] Task 3.2: `apps/worker/src/index.ts` — replaces the placeholder; constructs the worker, registers `missionWorkflow` + activities, starts polling
- [x] Task 3.3: `apps/worker/src/temporal-run-engine.test.ts` — runs `runRunEngineContract(() => new TemporalRunEngine(testDeps))` against `TestWorkflowEnvironment`
- [x] Task 3.4: Wire `apps/worker/vitest.config.ts` (mirroring `apps/api/vitest.config.ts`)

### Verification

- [x] `pnpm --filter @orcs-to/worker test` passes including the contract suite
- [x] Worker entry typechecks and `pnpm --filter @orcs-to/worker build` produces a `dist/` artifact

---

## Phase 4: Integration test + verification

End-to-end exercise of the workflow against a real Temporal dev server.

### Tasks

- [x] Task 4.1: `apps/worker/src/test/temporal-integration.test.ts` — connects to the Compose dev server, starts a workflow, signals approval, observes completion, asserts on `mission_runs` (gated behind `ORCS_SKIP_TEMPORAL_INTEGRATION=1`)
- [x] Task 4.2: README updates in `apps/worker/README.md` (or root README's worker section) describing how to run the dev server + the integration test
- [x] Task 4.3: Run `pnpm verify` workspace-wide and ensure green

### Verification

- [x] `pnpm verify` green
- [x] Integration test passes against the Compose dev server (manual; CI runs it when Docker is provisioned)
- [x] No leakage of Temporal types into `@orcs-to/core`

---

## Risks and Notes

- **Temporal worker bundling.** The `@temporalio/worker` bundler webpack-resolves the workflows file separately from the activities; importing Node built-ins in the workflow file is a runtime error. Mitigated by a clean `workflows.ts` that imports only types + `proxyActivities`.
- **Test environment startup time.** `TestWorkflowEnvironment.createTimeSkipping()` boots an embedded Temporal dev server; first start can be 5–10s. Tests use `beforeAll` so the cost is amortized.
- **Determinism.** Using `Date.now()` or `Math.random()` inside the workflow file fails the determinism check. The workflow uses `workflow.now()` and `workflow.uuid4()` exclusively.
- **`exactOptionalPropertyTypes` + Temporal types.** Some Temporal SDK options have `key?: T` rather than `key?: T | undefined`. Object spreads must omit undefined keys (use conditional spreads).

---

_Generated by Conductor. Update task checkboxes as you go._
