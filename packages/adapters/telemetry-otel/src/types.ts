import type {
  MeterProvider as ApiMeterProvider,
  TracerProvider as ApiTracerProvider,
} from "@opentelemetry/api";
import type { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";

/**
 * Wire format used to push spans + metrics off the box. `in-memory` is
 * for unit + contract tests — it skips the network entirely and lets
 * tests read spans back synchronously after `shutdown()`.
 */
export type OtelTelemetryProviderTransport = "otlp-http" | "otlp-grpc" | "in-memory";

/**
 * Construction options for {@link OtelTelemetryProvider}. All fields are
 * optional; sensible defaults pull `service.name` from `serviceName`,
 * fall back to `"orcs"`, honor `OTEL_EXPORTER_OTLP_ENDPOINT` via the
 * upstream exporter's own env handling when `endpoint` is unset, and
 * pick `transport: "otlp-http"` when omitted.
 *
 * Tests inject `tracerProvider` / `meterProvider` directly to bypass
 * the SDK construction path entirely; the contract suite uses the
 * `transport: "in-memory"` shortcut and reads spans through
 * `inMemorySpanExporter`.
 */
export type OtelTelemetryProviderOptions = {
  readonly serviceName?: string;
  readonly serviceVersion?: string;
  readonly environment?: string;
  readonly transport?: OtelTelemetryProviderTransport;
  readonly endpoint?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly resourceAttributes?: Readonly<Record<string, string | number | boolean>>;
  readonly tracerProvider?: ApiTracerProvider;
  readonly meterProvider?: ApiMeterProvider;
  readonly inMemorySpanExporter?: InMemorySpanExporter;
  /**
   * Override the metric export interval. Used by tests to force a
   * fast collect; default is the SDK's 60s.
   */
  readonly metricExportIntervalMillis?: number;
};
