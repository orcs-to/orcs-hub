# Implementation Plan: OpenTelemetry TelemetryProvider Adapter

**Track ID:** telemetry-otel_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [x] Complete

## Overview

Three short phases. Phase 1 scaffolds the package + dependency wiring. Phase 2 implements the `OtelTelemetryProvider` and the `Span` wrapper with full lifecycle + parent inheritance + post-end safety. Phase 3 adds the contract self-test against the in-memory exporter, the unit tests for the surfaces the contract does not exhaust (events with explicit context, metrics, shutdown), and the optional collector integration test.

Per `workflow.md` adapter rule: tests required at the contract boundary; the contract suite from `@orcs-to/core` is the canonical bar. Per `code_styleguides/typescript.md`: named exports, kebab-case files, `.js` extensions on imports, `type` over `interface` for data shapes, single-options-object args, return types on every exported function.

---

## Phase 1: Package Scaffold

Stand the package up with deps + tsconfig + vitest config so Phase 2 can compile against the OTel types.

### Tasks

- [x] Task 1.1: `packages/adapters/telemetry-otel/package.json` — name `@orcs-to/adapter-telemetry-otel`, version `0.0.0` (Changesets will bump on release), `type: "module"`, exports map mirroring the other adapters, scripts `build` / `typecheck` / `test`.
- [x] Task 1.2: `tsconfig.json` + `tsconfig.build.json` extending `../../../tsconfig.base.json` (mirror `packages/adapters/github`).
- [x] Task 1.3: `vitest.config.ts` — same shape as the other adapters (`include: ["src/**/*.test.ts"]`).
- [x] Task 1.4: `src/index.ts` placeholder — exports nothing yet, exists so `pnpm install` / `tsc --noEmit` succeed against the empty package.
- [x] Task 1.5: Run `pnpm install` at the workspace root to materialise the new package + OTel deps in the lockfile.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-telemetry-otel typecheck` clean.
- [x] Package resolves from the workspace (`pnpm ls @orcs-to/adapter-telemetry-otel` shows it).
- [x] No file > 500 lines.

### Commit

`chore(adapter/telemetry-otel): scaffold package (telemetry-otel_20260502)`

---

## Phase 2: OtelTelemetryProvider + Span Wrapper

Implement the provider and the span handle, end-state-safe.

### Tasks

- [x] Task 2.1: `src/types.ts` — `OtelTelemetryProviderOptions` (`serviceName`, `serviceVersion`, `environment`, `transport`, `endpoint`, `headers`, `resourceAttributes`, optional `tracerProvider` / `meterProvider` overrides for tests, optional `inMemorySpanExporter` for the in-memory path). Plus `OtelTelemetryProviderTransport = "otlp-http" | "otlp-grpc" | "in-memory"`.
- [x] Task 2.2: `src/otel-span.ts` — `OtelSpan` class implementing `Span`. Holds the underlying `api.Span`, the materialised `SpanContext` (orcs shape), and an `ended` flag. `setAttr` / `recordError` / `end` are no-ops once ended; `end(at?)` accepts an explicit end-time and forwards as `{ endTime: at }` to OTel.
- [x] Task 2.3: `src/otel-telemetry-provider.ts` — `OtelTelemetryProvider` class. Constructor builds (or accepts) a `NodeTracerProvider` + `MeterProvider`, registers the configured span processor / metric reader, and caches the orcs `Tracer` + `Meter`. `startSpan` builds a parent `Context` from `input.parent` when present (using `trace.setSpanContext`). `emitEvent` resolves the target span (explicit context → wrapped span → addEvent; active span via `trace.getActiveSpan()`; otherwise starts + ends a synthetic span). `recordMetric` resolves a histogram instrument by name, caches it, and records the value with attrs. `shutdown()` awaits `tracerProvider.shutdown()` + `meterProvider.shutdown()` and is idempotent.
- [x] Task 2.4: `src/index.ts` — named re-exports of `OtelTelemetryProvider`, `OtelSpan`, and the option / transport types.

### Verification

- [x] `pnpm --filter @orcs-to/core build` clean (so the adapter sees the latest interface).
- [x] `pnpm --filter @orcs-to/adapter-telemetry-otel typecheck` clean.
- [x] No file > 500 lines; named exports only; kebab-case filenames; `.js` import extensions on every relative import.

### Commit

`feat(adapter/telemetry-otel): implement OtelTelemetryProvider + span wrapper (telemetry-otel_20260502)`

---

## Phase 3: Contract Self-Test, Unit Tests, Integration Hook

Prove the provider passes the canonical contract, exhaust the surfaces the contract doesn't cover, and gate the real-collector test behind env.

### Tasks

- [x] Task 3.1: `src/otel-telemetry-provider.contract.test.ts` — wires `runTelemetryProviderContract(() => new OtelTelemetryProvider({ transport: "in-memory" }))`. Resets the in-memory exporter between tests via the helper exposed in Phase 2.
- [x] Task 3.2: `src/otel-telemetry-provider.test.ts` — focused unit tests:
  - span lifecycle: attrs land on the exported span, `recordError` produces an exception event, `end(at)` overrides the end-time.
  - parent inheritance: child `traceId` matches parent, `spanId` differs.
  - post-end safety: `setAttr` / `recordError` / `end` after `end()` are silent no-ops.
  - `emitEvent` with an explicit `spanContext` adds an event to the targeted span; without one, falls back to active span; without active, creates + immediately ends a synthetic span.
  - `recordMetric` records a histogram observation; same instrument name reuses the cached instrument.
  - `shutdown()` flushes pending spans and is idempotent.
- [x] Task 3.3: `src/otel-telemetry-provider.integration.test.ts` — gated by `ORCS_OTEL_COLLECTOR_URL`. Skips with `it.skip("requires ORCS_OTEL_COLLECTOR_URL")` when unset; logs the skip reason. When set, exports a single span and asserts the exporter promise resolves.
- [x] Task 3.4: Update `turbo.json` — append `ORCS_OTEL_COLLECTOR_URL` and `OTEL_EXPORTER_OTLP_ENDPOINT` to the `test` task's `env` list.
- [x] Task 3.5: `.changeset/telemetry-otel.md` — minor for `@orcs-to/adapter-telemetry-otel`.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-telemetry-otel test` green (contract + unit tests). 17 passed, 2 skipped (gated integration).
- [x] `pnpm verify` green workspace-wide (with the standard `ORCS_SKIP_*_INTEGRATION=1` env on hosts without Docker / testcontainers — same as every other Wave-2 track). All 42 turbo tasks green.
- [x] Wave-1 e2e smoke (`mission-lifecycle-e2e.test.ts`) still passes (skipped under env-gated mode, no behavioural change to `StdoutTelemetryProvider` introduced).
- [x] Biome clean (`pnpm exec biome check packages/adapters/telemetry-otel turbo.json .changeset/telemetry-otel.md`).

### Commit

`test(adapter/telemetry-otel): contract self-test + lifecycle / event / metric coverage (telemetry-otel_20260502)`
`chore(adapter/telemetry-otel): add changeset + turbo env passthrough (telemetry-otel_20260502)`
