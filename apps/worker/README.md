# @orcs-to/worker

Temporal-backed mission worker. Hosts the OSS implementation of the
[`RunEngine`](../../packages/core/src/providers/run-engine.ts) sacred
interface as `TemporalRunEngine`, plus the `missionWorkflow` workflow
and the activities it dispatches to.

## Layout

| File | Responsibility |
|------|----------------|
| `src/types.ts` | Workflow + activity input/output shapes shared between worker, client, tests |
| `src/workflows.ts` | The deterministic `missionWorkflow` — pure orchestration, no Node built-ins |
| `src/activities.ts` | Side-effecting activities (`allocateSandbox`, `dispatchAgent`, `enforceBudget`, `recordCheckpoint`, `produceReceipt`, `persistRunStatus`) |
| `src/persist-run-status.ts` | Idempotent `mission_runs` writes inside `withTenant` |
| `src/temporal-run-engine.ts` | `TemporalRunEngine` class — `RunEngine` implementation that wraps `@temporalio/client` |
| `src/index.ts` | Worker entry — connects to Temporal, registers workflow + activities, starts polling |

## Running locally

```bash
# Boot the Temporal dev server (and Postgres for it).
docker compose -f docker-compose.temporal.yml up -d

# Set required env and run the worker.
export ORCS_TEMPORAL_ADDRESS=127.0.0.1:7233
export ORCS_DATABASE_URL=postgres://orcs:orcs@localhost:5432/orcs
pnpm --filter @orcs-to/worker dev
```

The Temporal Web UI is reachable at <http://localhost:8233>.

## Testing

| Command | Scope |
|---------|-------|
| `pnpm --filter @orcs-to/worker test` | Unit + contract tests against an in-process `TestWorkflowEnvironment` |
| `ORCS_SKIP_TEMPORAL_INTEGRATION=1 pnpm --filter @orcs-to/worker test` | Same, but skip even the embedded Temporal env (use when Docker / native bridge is unavailable) |
| `ORCS_TEMPORAL_INTEGRATION=1 pnpm --filter @orcs-to/worker test` | Adds the Compose-managed end-to-end test (requires the dev server above) |

The contract suite runs the eight required `runRunEngineContract`
assertions against a live `TemporalRunEngine` so regressions surface
locally before they reach CI.

## Stubbed collaborators

| Activity | Stub today | Owning track |
|----------|------------|--------------|
| `allocateSandbox` | Synthetic `sbx-<runId>` id via `NoopSandboxProvider` | `docker-sandbox_20260502` |
| `dispatchAgent` | Synthetic plan + summary via `NoopAgentAdapter` | future agent-adapter track |
| `enforceBudget` | No-op | future billing track |
| `produceReceipt` | Synthetic `rct-<runId>` id, no row written | future receipt-generation track |

`persistRunStatus` is the only activity that performs real I/O against
`mission_runs`. Replacing the stubbed activities does not change the
workflow shape — the contract is the activity signature.
