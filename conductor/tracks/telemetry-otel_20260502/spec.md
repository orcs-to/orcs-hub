# Specification: OpenTelemetry TelemetryProvider Adapter

**Track ID:** telemetry-otel_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Ship `@orcs-to/adapter-telemetry-otel`, the first real `TelemetryProvider` implementation backed by `@opentelemetry/api` + `@opentelemetry/sdk-trace-node` + `@opentelemetry/sdk-metrics`. The adapter exports orcs spans/events/metrics over OTLP (HTTP or gRPC) to any OpenTelemetry-compatible collector — Jaeger, Honeycomb, Datadog, Grafana Tempo, OpenTelemetry Collector, etc. — without any orcs-side code change.

The default OSS wiring stays `StdoutTelemetryProvider`. Operators that want real distributed tracing point `apps/worker` (and eventually `apps/api`) at the OTel adapter via env config; nothing else changes.

## Context

Wave 1-2 shipped 5 of the 8 sacred provider interfaces with their real adapters (Temporal `RunEngine`, Docker `SandboxProvider`, Claude Code `AgentAdapter`, MCP `ToolProvider`, Better Auth `AuthProvider`). Telemetry was deferred to a stdout shim because the lifecycle worked end-to-end without distributed traces. The shim is sufficient for local debugging but it loses every cross-process correlation: a mission that hops `api → worker → sandbox → agent → tool` shows up as five disjoint stderr streams with no shared trace id.

This track closes that gap. The provider is the canonical OTel surface: the OSS deploy ships with it dormant; the moment an operator sets `OTEL_EXPORTER_OTLP_ENDPOINT` and swaps the provider in `apps/worker/src/index.ts`, every existing `startSpan` / `emitEvent` / `recordMetric` call lights up in their collector.

Stay-in-lane rule: this track owns `packages/adapters/telemetry-otel/` only. Bootstrap wiring in `apps/worker/src/index.ts` stays on the stdout default; that switch is a follow-up track. The only file outside the package this track touches is `turbo.json` to add `ORCS_OTEL_COLLECTOR_URL` and `OTEL_EXPORTER_OTLP_ENDPOINT` to the env passthrough so the optional integration test can read them.

## User Story

- **As an orcs operator**, I want to point orcs at my existing OpenTelemetry collector by setting `OTEL_EXPORTER_OTLP_ENDPOINT`, so I can see mission spans next to the rest of my services without bespoke shipping.
- **As an orcs maintainer**, I want a real `TelemetryProvider` exercised against the same contract suite as the no-op, so the OSS-vs-Cloud divergence stays at the wiring layer rather than the contract layer.
- **As an orc/agent author**, I want spans I emit during a mission to inherit the parent trace produced upstream by the worker, so a single `traceId` stitches the whole mission together in any backend.

## Acceptance Criteria

- [ ] New package `packages/adapters/telemetry-otel` (`@orcs-to/adapter-telemetry-otel`, minor 0.1.0) exporting `OtelTelemetryProvider` plus the `OtelTelemetryProviderDeps` / `OtelTelemetryProviderOptions` config types.
- [ ] `OtelTelemetryProvider implements TelemetryProvider` from `@orcs-to/core` and passes `runTelemetryProviderContract(() => new OtelTelemetryProvider(deps))` from the core contract suite. The contract test runs against an in-memory exporter so no collector is required.
- [ ] `startSpan({ name, attrs, parent })` creates a span via `@opentelemetry/api` `tracer.startSpan`. The returned orcs `Span` proxies `setAttr`, `recordError`, and `end` to the underlying OTel span. The `context()` accessor returns OTel's real `traceId` / `spanId` (16-byte / 32-byte hex).
- [ ] Child span inheritance: `startSpan({ parent })` produces a span whose `traceId` matches the parent's `traceId` and whose `spanId` differs from the parent's `spanId`.
- [ ] Post-end safety: subsequent `setAttr`, `recordError`, and `end` calls on an ended span are silent no-ops; they never throw.
- [ ] `emitEvent({ name, attrs, spanContext })` records a span event. If `spanContext` is provided it attaches to that span via OTel's `Context` API; otherwise it attaches to the active context (or a synthetic short-lived span if none exists).
- [ ] `recordMetric({ name, value, unit, attrs })` records via an `@opentelemetry/api` `Meter`. Numeric values become histogram observations; the meter is built once and cached.
- [ ] Configurable export transport: callers pick `otlp-http` (default) or `otlp-grpc` via `OtelTelemetryProviderOptions.transport`. Endpoint comes from `options.endpoint`, falling back to `OTEL_EXPORTER_OTLP_ENDPOINT`.
- [ ] `shutdown()` flushes pending exports and tears down the SDK so `apps/worker` can call it during graceful shutdown without dropped spans.
- [ ] Unit tests cover: span lifecycle (start → setAttr → recordError → end), parent inheritance, post-end safety, event emission with and without explicit `spanContext`, metric recording, `shutdown()` idempotency.
- [ ] Optional integration test gated by `ORCS_OTEL_COLLECTOR_URL` that exports a span to a real collector and confirms it landed (skipped by default with a logged reason).
- [ ] `turbo.json` env passthrough extended with `ORCS_OTEL_COLLECTOR_URL` and `OTEL_EXPORTER_OTLP_ENDPOINT` so Turbo cache stays correct when those vars change.
- [ ] `pnpm verify` green workspace-wide.
- [ ] Wave-1 e2e smoke (`mission-lifecycle-e2e.test.ts`) still passes — no behavioural change to `StdoutTelemetryProvider`.

## Dependencies

- `repo-skeleton_20260502` (closed) — `TelemetryProvider` interface + contract suite + the `StdoutTelemetryProvider` no-op the new adapter mirrors.

## Out of Scope

- Bootstrapping `OtelTelemetryProvider` inside `apps/worker/src/index.ts`. The default stays stdout in this track; the swap is a one-liner follow-up track that picks the provider based on env.
- A higher-level `withSpan`/decorator helper in `packages/telemetry`. The `TelemetryProvider` surface is the only thing standardised in v0.
- Custom resource attributes beyond service name + version + environment.
- Auto-instrumentation of HTTP / Postgres / Temporal — orcs only emits explicit spans in v0; auto-instrumentation is left to the operator's collector pipeline.
- Log signal export. v0 ships traces + metrics only; logs continue to flow via pino + stderr.

## Technical Notes

- **`@opentelemetry/api` 1.x** — version-stable, the only thing imported into hot paths so SDK swaps don't ripple.
- **`@opentelemetry/sdk-trace-node` 1.x** with `BatchSpanProcessor` for the OTLP exporters; `SimpleSpanProcessor` is exposed for the in-memory exporter the contract test uses.
- **`@opentelemetry/sdk-metrics` 1.x** with `PeriodicExportingMetricReader` over the OTLP metrics exporter. Histogram instrument by default; counter / up-down-counter are not surfaced in v0 because `MetricInput.value` is a single scalar without an instrument hint.
- **`@opentelemetry/exporter-trace-otlp-http`** + **`@opentelemetry/exporter-metrics-otlp-http`** for the default HTTP transport. gRPC is opt-in to keep the dep graph small for the common case.
- **`@opentelemetry/resources`** + **`@opentelemetry/semantic-conventions`** to set `service.name`, `service.version`, `deployment.environment`. Defaults: `orcs`, the package version, `process.env.NODE_ENV ?? "development"`.
- **In-memory exporter** for unit + contract tests via `@opentelemetry/sdk-trace-base` `InMemorySpanExporter`. Tests construct the provider with `transport: "in-memory"` and read back spans synchronously after `shutdown()`.
- **Span handle end-state safety** — the wrapper holds a boolean `ended` flag; once flipped, all mutation methods early-return. This mirrors `StdoutSpan` exactly.
- **Active-context coordination** — `emitEvent` without an explicit `spanContext` calls `trace.getActiveSpan()`. If absent, it starts a short-lived span (`name = "{event.name}.event"`), records the event, and ends it immediately. This keeps the contract guarantee "events never throw" without silently dropping the data.
- **Configurable endpoint** is plumbed only through OTel's exporter constructors; we don't reinvent env parsing. `process.env.OTEL_EXPORTER_OTLP_ENDPOINT` is honored by the upstream exporters automatically when the option is unset.

## Notes for Reviewers

- The `TelemetryProvider` interface stays untouched. This track is purely additive at the adapter layer.
- The package depends on `@orcs-to/core` for the interface only — no runtime coupling, so future `TelemetryProvider` v2 surfaces can ship a parallel adapter without forking this one.
