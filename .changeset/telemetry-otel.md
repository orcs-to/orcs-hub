---
"@orcs-to/adapter-telemetry-otel": minor
---

Ship `@orcs-to/adapter-telemetry-otel` — the first real `TelemetryProvider` for orcs.

`@orcs-to/adapter-telemetry-otel` (initial public release)
- `OtelTelemetryProvider` class implementing the sacred `TelemetryProvider` contract from `@orcs-to/core`. Translates orcs spans, events, and metrics into OpenTelemetry SDK calls and exports them over OTLP-HTTP (default) or OTLP-gRPC (opt-in) to any OTel-compatible collector — Jaeger, Honeycomb, Datadog, Tempo, the OTel Collector itself, etc.
- `OtelSpan` wrapper that proxies orcs `setAttr` / `recordError` / `end` to an underlying `@opentelemetry/api` `Span`. End-state safe: post-`end()` mutations are silent no-ops, never throw.
- Span context inheritance: `startSpan({ parent })` honors the parent's `traceId` so a mission stitches together across `api → worker → sandbox → agent → tool` hops in a single distributed trace.
- `emitEvent` resolves the carrier span in three tiers: explicit `spanContext` → active span via `trace.getActiveSpan()` → synthetic short-lived span. Events are never silently dropped.
- `recordMetric` records via a cached `Histogram` instrument; the instrument is built once per metric name.
- Configurable `serviceName` / `serviceVersion` / `environment` resource attrs, plus arbitrary `resourceAttributes`. Endpoint comes from `options.endpoint`; the upstream exporter honors `OTEL_EXPORTER_OTLP_ENDPOINT` automatically when unset.
- `shutdown()` flushes pending exports and tears down owned tracer / meter providers. Idempotent — safe to call from a graceful-shutdown path.
- Contract self-test runs `runTelemetryProviderContract(...)` against the in-memory exporter (`transport: "in-memory"`) — no collector required for unit tests.
- Optional collector integration test gated by `ORCS_OTEL_COLLECTOR_URL` (skipped by default).

Workspace `turbo.json` adds `ORCS_OTEL_COLLECTOR_URL` and `OTEL_EXPORTER_OTLP_ENDPOINT` to the test task's env passthrough.
