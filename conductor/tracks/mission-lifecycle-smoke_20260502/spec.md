# Specification: Mission Lifecycle Integration Smoke Test

**Track ID:** mission-lifecycle-smoke_20260502
**Type:** Test / Integration
**Created:** 2026-05-02
**Status:** Draft

## Summary

Wire the four real provider implementations shipped by the previous parallel
batch (`TemporalRunEngine`, `DockerSandboxProvider` /
`MemoryDockerSandboxProvider`, `BetterAuthProvider`, `McpToolProvider`) into
a single end-to-end smoke test that exercises the full mission lifecycle:

1. A real Postgres instance (testcontainers) with migrations + RLS + Better
   Auth schema applied.
2. A self-contained Temporal server (`TestWorkflowEnvironment.createLocal()`)
   running the real `missionWorkflow`.
3. A stub MCP server (`startStubMcpServer`) wired into a real
   `McpToolProvider`.
4. A real Docker-shaped sandbox provider (`MemoryDockerSandboxProvider` —
   the in-memory variant of `DockerSandboxProvider` with the same external
   shape) so the test does not require a Docker daemon.
5. A real `BetterAuthProvider` whose Better Auth signup flow seeds the user
   row, followed by `withTenant`-scoped seed of the org + membership +
   mission rows.

The test calls `engine.start({ mission })`, observes a `started` event,
waits for the workflow to reach the checkpoint, sends an approval signal
via `engine.resume(...)`, observes the `completed` event with the receipt
id, and asserts the `mission_runs` table reflects every status transition
(`queued → running → checkpointed → succeeded`).

This validates the v0.1 "killer demo" path at the architectural level —
the real coding agent loop is still no-op (`AgentAdapter` is stubbed), but
every other provider seam is exercised by real code.

## Context

The previous parallel-team batch shipped four real provider implementations
that already pass their individual contract suites. What was missing is the
integrated proof: a test that wires the four real providers together,
boots them on real infrastructure (Postgres + Temporal + MCP server), and
demonstrates that a `Mission` row in the database round-trips through the
full lifecycle and produces a receipt id.

The smoke test is deliberately narrow:

- Exhaustive coverage is the responsibility of each adapter's own test
  suite.
- Failure-branch coverage (cancellation, timeouts, tool errors) is left to
  individual integration tests that already exist.
- The point of this track is to demonstrate that the integrated machine
  actually runs, end-to-end, in one process.

## User Story

- **As an orcs maintainer**, I want one test I can run locally that boots
  the real Postgres + Temporal stack and watches a mission walk through
  every status transition, so that regressions across provider boundaries
  surface before they reach a production deploy.
- **As a reviewer of any future adapter PR**, I want a single command
  (`pnpm --filter @orcs-to/worker test` with the e2e env unset, or
  `ORCS_SKIP_E2E=1` everywhere) that proves the integrated pathway is
  unaffected.
- **As a CI maintainer**, I want the test to skip cleanly on environments
  without Docker (so unit suites stay fast) but to be opt-in via env on
  the dedicated e2e job.

## Acceptance Criteria

- [ ] New test file `apps/worker/src/test/mission-lifecycle-e2e.test.ts`
      exercises the integrated stack end-to-end.
- [ ] The test boots ephemeral Postgres via testcontainers and applies the
      Drizzle migrations + `rls.sql` policies + Better Auth schema (via
      the existing `@orcs-to/db` migration setup).
- [ ] The test boots `TestWorkflowEnvironment.createLocal()` for a
      self-contained Temporal dev server (no external Docker container
      orchestration required for the e2e itself; testcontainers handles
      Postgres only).
- [ ] The test boots a stub MCP server via `startStubMcpServer` and wires
      it into a real `McpToolProvider`.
- [ ] `TemporalRunEngine` is constructed with real `MemoryDockerSandboxProvider`,
      real `McpToolProvider` (used to verify tool listing pre-dispatch),
      real `BetterAuthProvider` (used to sign up a user and resolve the
      session), no-op `AgentAdapter` / `BillingProvider` / `StorageProvider` /
      `TelemetryProvider`.
- [ ] An Org + User + Mission row is created via Better Auth signup +
      `withTenant`-scoped Drizzle inserts.
- [ ] `engine.start({ mission })` returns `ok`; `engine.observe(...)`
      yields a `started` event.
- [ ] The workflow reaches a `checkpoint` event (mission has
      `approvalKind: "manual"` so the existing workflow takes the
      checkpoint branch — no instrumentation required).
- [ ] `engine.resume({ missionRunId })` sends the `approval-received`
      signal; the workflow continues and yields a `completed` event with
      a receipt id.
- [ ] After the workflow terminates, the `mission_runs` row for the run
      shows `status = "succeeded"` and contains a non-null `sandbox_id`,
      `checkpoint_id`, `receipt_id`, and `ended_at`.
- [ ] The test is skipped when `ORCS_SKIP_E2E=1` (and ALSO when Docker is
      unavailable to testcontainers — the test file detects the failure
      cleanly and reports a skip).
- [ ] `pnpm verify` (typecheck + lint + test) is green workspace-wide
      with `ORCS_SKIP_E2E=1` set (so contributors without Docker can
      still run `verify`).
- [ ] No instrumentation changes to `apps/worker/src/workflows.ts` or
      `apps/worker/src/activities.ts` are required — the existing
      `manual` approval branch already produces the deterministic
      checkpoint path.

## Dependencies

- `temporal-worker_20260502` (closed) — provides `TemporalRunEngine`,
  `missionWorkflow`, `createActivities`, the `persistRunStatus` activity.
- `docker-sandbox_20260502` (closed) — provides
  `MemoryDockerSandboxProvider`, the test-friendly sibling of
  `DockerSandboxProvider`.
- `mcp-tool-provider_20260502` (closed) — provides `McpToolProvider`,
  `InMemoryToolsRepository`, `startStubMcpServer`.
- `better-auth_20260502` (closed) — provides `BetterAuthProvider`,
  `createBetterAuth`.
- `repo-skeleton_20260502` (closed) — provides the workspace, db schema,
  `withTenant`, `runRunEngineContract`.

## Out of Scope

- **Real Docker daemon usage.** The smoke test uses
  `MemoryDockerSandboxProvider` so contributors without Docker Desktop
  can still run the e2e. Each adapter's own integration test exercises
  the real Docker socket; this track does not duplicate that.
- **Cloud-managed Temporal.** The test uses `TestWorkflowEnvironment` for
  reproducibility. The Compose-based dev server flow exercised by the
  parallel `temporal-integration.test.ts` already covers that variant.
- **Real agent dispatch.** The `AgentAdapter` remains the
  `NoopAgentAdapter`; the smoke test asserts on lifecycle progression,
  not on agent output quality.
- **Failure branches.** Individual adapter test suites cover cancel /
  timeout / authz-deny. This track owns only the happy path.
- **Multiple concurrent missions.** Single mission, single run.
- **Receipts persistence to a `receipts` table.** The
  `produceReceipt` activity still emits a synthetic id; persistence to
  `receipts` is the responsibility of the future receipt-generation
  track.

## Technical Notes

- **Self-contained Temporal.** `TestWorkflowEnvironment.createLocal()`
  spins up an embedded Temporal dev server in-process. This avoids
  requiring `docker compose -f docker-compose.temporal.yml up` for the
  smoke test itself. Postgres still uses testcontainers (Docker required
  for testcontainers-postgres regardless).
- **Provider lineup.** The smoke test wires:
  - `engine`: real `TemporalRunEngine`
  - `db`: real Drizzle client against testcontainers Postgres
  - `auth`: real `BetterAuthProvider` + Better Auth signup
  - `tools`: real `McpToolProvider` + stub MCP server (proves the
    integrated stack can list tools end-to-end via MCP)
  - `sandbox`: `MemoryDockerSandboxProvider` (real `DockerSandboxProvider`
    sibling that does not need a Docker socket)
  - `agent`, `billing`, `storage`, `telemetry`: noop / memory / stdout
    defaults from `@orcs-to/core`
- **Approval kind.** The mission carries `approvalKind: "manual"` so the
  workflow's `if (!approved)` branch fires deterministically. No edits
  to `workflows.ts` are required.
- **Skip semantics.** Two skip conditions:
  - `ORCS_SKIP_E2E=1` → explicit opt-out (CI on environments without
    Docker; matches the spirit of `ORCS_SKIP_TEMPORAL_INTEGRATION` and
    `ORCS_SKIP_DOCKER_INTEGRATION`).
  - Postgres container fails to start → vitest reports the failure as a
    test error rather than a skip, so contributors get a clear signal
    rather than a silent green.
- **`mission_runs` assertions.** After the workflow completes, the test
  reads the row from the database (using `withTenant`) and asserts the
  presence of the expected fields for the `succeeded` terminal status.
- **Cleanup discipline.** `afterAll` tears down the Postgres container,
  the Temporal env, and the stub MCP server. Worker shutdown is awaited.

## Definition of Done

A reviewer can:

1. Run `pnpm install && pnpm verify` and see green (with `ORCS_SKIP_E2E=1`
   if Docker is unavailable).
2. On a workstation with Docker Desktop running, set
   `ORCS_RUN_E2E=1 pnpm --filter @orcs-to/worker test` and watch the
   mission lifecycle test pass end-to-end against real Postgres +
   embedded Temporal + real MCP server + real auth.
3. Inspect the `mission_runs` row after the run and verify the lifecycle
   transitions are durably written.

---

_Generated by Conductor. Review and edit as needed._
