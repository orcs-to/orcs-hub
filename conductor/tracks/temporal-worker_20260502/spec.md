# Specification: Temporal-backed RunEngine in apps/worker

**Track ID:** temporal-worker_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Implement the OSS `RunEngine` against Temporal. The mission lifecycle (`start → plan → allocate sandbox → run agent → call tools → checkpoint → wait for approval → resume → produce receipt → close`) is modeled as a Temporal workflow running inside `apps/worker`, dispatched by a `TemporalRunEngine` class that satisfies `runRunEngineContract`. State transitions persist to `mission_runs` via `@orcs-to/db`.

Sandbox / agent / tool collaborators are stubbed via the no-op providers from `@orcs-to/core` — the real adapters are owned by parallel tracks (`docker-sandbox`, `mcp-tool-provider`, the future agent-adapter track). The contract here is the workflow shape and the persistence model; later tracks swap real activities behind the same workflow signatures.

## Context

This is the first concrete adapter for a sacred provider interface. Two pressures apply simultaneously:

1. **The interface is the contract.** `TemporalRunEngine` must satisfy the same `runRunEngineContract` as `NoopRunEngine`. Anything Temporal-shaped that leaks past the engine boundary (workflow ids, workflow handles, Temporal-specific errors) is a design failure.
2. **The OSS deployment must be one container.** Temporal dev server lives in a sibling container per `docker-compose.temporal.yml`; the worker registers workflows + activities and connects out to it. Cloud later swaps in Temporal Cloud connection params via the same `TemporalRunEngine` constructor.

Workflow code runs in Temporal's deterministic sandbox — no network, no `Date.now()` outside `Workflow.now()`, no native modules. This forces a clean split: `missionWorkflow` is pure orchestration, `activities/*` perform side effects (DB writes, sandbox calls, agent dispatch).

## User Story

- **As an orcs operator**, I want to start a mission and have it durably executed by a Temporal workflow that survives worker restarts, so that long-running approvals and sandboxed agent steps cannot be lost to a process crash.
- **As an orcs developer**, I want a single `TemporalRunEngine` class that hides Temporal's client/handle/signal API behind the `RunEngine` interface, so that the API server, CLI, and tests can all start/cancel/resume missions without learning Temporal SDK semantics.
- **As an integrator of the docker-sandbox / mcp-tool-provider / agent-adapter tracks**, I want activities with stable input/output shapes already wired into the workflow, so that I can swap a no-op activity for a real one without touching the workflow.

## Acceptance Criteria

- [ ] `TemporalRunEngine` class implements `RunEngine` and passes `runRunEngineContract(() => new TemporalRunEngine(deps))` against an in-memory test runtime
- [ ] `apps/worker` boots a Temporal worker that registers `missionWorkflow` and the activities it calls (`allocateSandbox`, `dispatchAgent`, `enforceBudget`, `recordCheckpoint`, `produceReceipt`, `persistRunStatus`)
- [ ] `docker-compose.temporal.yml` at the repo root runs a local Temporal dev server suitable for integration testing
- [ ] An integration test starts a workflow, observes a `checkpoint` event, sends an `approval-received` signal, and observes the workflow complete with a receipt id; gated behind `ORCS_SKIP_TEMPORAL_INTEGRATION=1`
- [ ] `mission_runs` rows are written at every transition: `queued → running → checkpointed → succeeded` (and the failure / cancellation branches)
- [ ] All worker code accepts `AbortSignal` where the contract requires it; cancellation translates to a Temporal workflow cancellation
- [ ] `pnpm verify` (typecheck + lint + test) green workspace-wide
- [ ] No worker-internal types leak into `@orcs-to/core`; the only addition to `core` allowed is if a strictly-needed type is missing on the interface (none expected)

## Dependencies

- `repo-skeleton_20260502` (closed) — provides the `RunEngine` interface, contract suite, `@orcs-to/db` schema, and monorepo tooling

This track does **not** depend on the parallel docker-sandbox / mcp-tool-provider / better-auth tracks; it stubs their collaborators via the no-op providers from `@orcs-to/core` and leaves clearly-scoped TODOs that the later tracks resolve.

## Out of Scope

- **Real Docker sandbox allocation.** `allocateSandbox` activity calls `NoopSandboxProvider` and returns a synthetic sandbox id. The `docker-sandbox_20260502` track replaces the implementation behind the activity; the workflow does not change.
- **Real agent dispatch.** `dispatchAgent` activity calls `NoopAgentAdapter` and emits a synthetic plan. The future agent-adapter track replaces it.
- **Real tool calls.** Tool calling is part of the agent loop; no tool calls inside the workflow itself in v0.
- **Multi-attempt retries.** v0 = single attempt per mission run. Retry-on-failure is a later track once the failure taxonomy is clear.
- **Production-grade Temporal deployment.** `docker-compose.temporal.yml` runs the dev server image (`temporalio/auto-setup`); production HA is a deployment concern, not an interface concern.
- **Receipt persistence to Postgres.** v0 emits a synthetic receipt id back through the engine's `completed` event but does not write to a `receipts` table — that table belongs to a future receipt-generation track. The schema exists; the worker writing to it does not.
- **Cross-mission scheduling / fairness.** The worker registers one task queue and consumes work FIFO. Priority + fairness is later.

## Technical Notes

- **Workflow isolation.** `missionWorkflow` lives in its own file (`workflows.ts`) imported via Temporal's bundler; activities are imported through `proxyActivities` so the deterministic sandbox is not contaminated by Node built-ins.
- **Activity signatures.** Each activity takes a single options-object input and returns either `void` or a serializable value. Errors thrown from activities are wrapped by Temporal as `ActivityFailure`; the workflow handles them as failure-branch transitions.
- **Engine handle.** `TemporalRunEngine.start` calls `client.workflow.start(missionWorkflow, { workflowId: missionRunId, args: [...] })` and returns the `MissionRunId` (which doubles as the Temporal `workflowId` — they are 1:1 for v0).
- **Observe.** `observe` polls workflow history events through the client (`describeWorkflowExecution` + history page) and translates Temporal events into `RunEngineEvent` shapes. v0 implementation may be a simple poll loop with backoff; a streaming variant lands in a later track.
- **Cancel / resume.** `cancel` calls `handle.cancel({ reason })`; `resume` sends the `approval-received` signal to the running workflow.
- **AbortSignal.** Each engine method opts into `AbortController.abort` by detaching the in-flight Temporal call; cancellation of the run itself is a separate workflow `cancel`.
- **Persistence.** `persistRunStatus` is the only activity that writes to `mission_runs`. The workflow calls it at every state transition and again at termination; it is idempotent on `(missionRunId, status)`.
- **Test runtime.** `@temporalio/testing` provides `TestWorkflowEnvironment` for unit tests; integration tests connect to the Compose-managed dev server and skip with `ORCS_SKIP_TEMPORAL_INTEGRATION=1` when Docker is unavailable.
- **No default exports** in `apps/worker/src/*` — same rule as packages.
- **Filenames** — kebab-case throughout.
- **Imports** — `.js` extensions per NodeNext.

## Definition of Done

A reviewer can:
1. Pull the branch, run `pnpm install && pnpm verify` and see green
2. `docker compose -f docker-compose.temporal.yml up -d` and run the integration test against the dev server, observing the workflow lifecycle in the Temporal UI
3. Read `apps/worker/src/temporal-run-engine.ts` and understand how the `RunEngine` contract is satisfied without referring to Temporal docs
4. See `mission_runs` rows in Postgres reflecting every lifecycle transition (verified via the integration test's post-run assertions or by query against the dev DB)

---

_Generated by Conductor. Review and edit as needed._
