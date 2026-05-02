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
| `pnpm --filter @orcs-to/worker test` | Unit + contract tests + integrated smoke (boots Postgres via testcontainers + embedded Temporal) |
| `ORCS_SKIP_TEMPORAL_INTEGRATION=1 pnpm --filter @orcs-to/worker test` | Skip the embedded Temporal env contract suite (use when the Temporal native bridge is unavailable) |
| `ORCS_SKIP_E2E=1 pnpm --filter @orcs-to/worker test` | Skip the integrated mission-lifecycle smoke (use when Docker / testcontainers is unavailable) |
| `ORCS_TEMPORAL_INTEGRATION=1 pnpm --filter @orcs-to/worker test` | Adds the Compose-managed end-to-end test (requires the dev server above) |

The contract suite runs the eight required `runRunEngineContract`
assertions against a live `TemporalRunEngine` so regressions surface
locally before they reach CI.

### Mission-lifecycle smoke (`mission-lifecycle-smoke_20260502`)

`src/test/mission-lifecycle-e2e.test.ts` is the integrated smoke that
proves the four real provider implementations from the previous
parallel batch wire together end-to-end:

| Provider | Implementation in this smoke |
|----------|------------------------------|
| `RunEngine` | Real `TemporalRunEngine` against `TestWorkflowEnvironment.createLocal()` |
| `SandboxProvider` | Real `MemoryDockerSandboxProvider` (Docker-shape, no Docker socket) |
| `ToolProvider` | Real `McpToolProvider` against an in-process stub MCP server |
| `AuthProvider` | Real `BetterAuthProvider` against the live Postgres |
| `AgentAdapter` / `BillingProvider` / `StorageProvider` / `TelemetryProvider` | No-op defaults from `@orcs-to/core` |

The smoke seeds an Org (direct insert, no RLS on `organizations`),
signs up a User via Better Auth's signup API, inserts a Membership +
Mission row inside `withTenant`, then walks the workflow through
`start → started → checkpoint → resume → completed` and asserts the
durable `mission_runs` row reflects the lifecycle.

Skip via `ORCS_SKIP_E2E=1` on environments without Docker (the
testcontainers Postgres boot needs the daemon).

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
