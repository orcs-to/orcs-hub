import { createRequire } from "node:module";

import {
  type MeterProvider as ApiMeterProvider,
  type Span as ApiSpan,
  type TracerProvider as ApiTracerProvider,
  type Histogram,
  type Meter,
  TraceFlags,
  type Tracer,
  context as otelContext,
  trace as otelTrace,
} from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { Resource } from "@opentelemetry/resources";
import {
  type MetricReader,
  PeriodicExportingMetricReader,
  MeterProvider as SdkMeterProvider,
} from "@opentelemetry/sdk-metrics";
import {
  BatchSpanProcessor,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  type SpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import {
  SEMRESATTRS_DEPLOYMENT_ENVIRONMENT,
  SEMRESATTRS_SERVICE_NAME,
  SEMRESATTRS_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";

import type {
  MetricInput,
  Span,
  SpanContext,
  SpanInput,
  TelemetryEventInput,
  TelemetryProvider,
} from "@orcs-to/core";

import { OtelSpan } from "./otel-span.js";
import type { OtelTelemetryProviderOptions } from "./types.js";

const TRACER_NAME = "@orcs-to/adapter-telemetry-otel";
const TRACER_VERSION = "0.1.0";
const DEFAULT_SERVICE_NAME = "orcs";

/**
 * Real OpenTelemetry-backed `TelemetryProvider`. Translates orcs spans /
 * events / metrics into OTel SDK calls so any OTLP-compatible collector
 * (Jaeger, Honeycomb, Datadog, Tempo, the OTel Collector itself) ingests
 * orcs telemetry without adapter-side code changes.
 *
 * Construction defaults are operator-friendly: pick `transport: "otlp-http"`
 * (the default), set `OTEL_EXPORTER_OTLP_ENDPOINT` in the environment,
 * and the rest is handled by the upstream SDK. Tests use
 * `transport: "in-memory"` and pull spans through the
 * `getInMemorySpanExporter()` helper.
 */
export class OtelTelemetryProvider implements TelemetryProvider {
  private readonly tracerProvider: ApiTracerProvider;
  private readonly meterProvider: ApiMeterProvider;
  private readonly tracer: Tracer;
  private readonly meter: Meter;
  private readonly histograms = new Map<string, Histogram>();
  private readonly inMemorySpanExporter: InMemorySpanExporter | null;

  // We hold strong refs to the SDK instances we created so `shutdown()` can
  // flush + tear them down. When the caller injects their own providers we
  // leave shutdown to them.
  private readonly ownedTracerProvider: NodeTracerProvider | null;
  private readonly ownedMeterProvider: SdkMeterProvider | null;
  private isShutdown = false;

  constructor(options: OtelTelemetryProviderOptions = {}) {
    const serviceName = options.serviceName ?? DEFAULT_SERVICE_NAME;
    const serviceVersion = options.serviceVersion ?? TRACER_VERSION;
    const environment = options.environment ?? process.env["NODE_ENV"] ?? "development";
    const transport = options.transport ?? "otlp-http";

    const resource = new Resource({
      [SEMRESATTRS_SERVICE_NAME]: serviceName,
      [SEMRESATTRS_SERVICE_VERSION]: serviceVersion,
      [SEMRESATTRS_DEPLOYMENT_ENVIRONMENT]: environment,
      ...(options.resourceAttributes ?? {}),
    });

    if (options.tracerProvider) {
      this.tracerProvider = options.tracerProvider;
      this.ownedTracerProvider = null;
      this.inMemorySpanExporter = options.inMemorySpanExporter ?? null;
    } else {
      const { processor, inMemoryExporter } = buildSpanProcessor(transport, options);
      this.inMemorySpanExporter = inMemoryExporter;
      const provider = new NodeTracerProvider({
        resource,
        spanProcessors: [processor],
      });
      this.tracerProvider = provider;
      this.ownedTracerProvider = provider;
    }

    if (options.meterProvider) {
      this.meterProvider = options.meterProvider;
      this.ownedMeterProvider = null;
    } else {
      const reader = buildMetricReader(transport, options);
      if (reader) {
        const provider = new SdkMeterProvider({ resource, readers: [reader] });
        this.meterProvider = provider;
        this.ownedMeterProvider = provider;
      } else {
        // in-memory transport: build a meter provider with no readers so
        // recordMetric still resolves to a real Meter without exporting.
        const provider = new SdkMeterProvider({ resource });
        this.meterProvider = provider;
        this.ownedMeterProvider = provider;
      }
    }

    this.tracer = this.tracerProvider.getTracer(TRACER_NAME, TRACER_VERSION);
    this.meter = this.meterProvider.getMeter(TRACER_NAME, TRACER_VERSION);
  }

  startSpan(input: SpanInput): Span {
    const startContext = input.parent
      ? otelTrace.setSpanContext(otelContext.active(), {
          traceId: input.parent.traceId,
          spanId: input.parent.spanId,
          traceFlags: TraceFlags.SAMPLED,
          isRemote: true,
        })
      : otelContext.active();

    const apiSpan = this.tracer.startSpan(
      input.name,
      input.attrs ? { attributes: { ...input.attrs } } : {},
      startContext,
    );
    return new OtelSpan(apiSpan, toOrcsSpanContext(apiSpan));
  }

  emitEvent(input: TelemetryEventInput): void {
    const attrs = input.attrs ? { ...input.attrs } : undefined;

    if (input.spanContext) {
      // The caller pinned a target span by its context. Build a parent
      // context, start a zero-duration child to carry the event, and end
      // it. addEvent on a wrapped non-recording span is dropped silently
      // by OTel, so we use a real child span instead.
      const ctx = otelTrace.setSpanContext(otelContext.active(), {
        traceId: input.spanContext.traceId,
        spanId: input.spanContext.spanId,
        traceFlags: TraceFlags.SAMPLED,
        isRemote: true,
      });
      const child = this.tracer.startSpan(`${input.name}.event`, {}, ctx);
      child.addEvent(input.name, attrs);
      child.end();
      return;
    }

    const active = otelTrace.getActiveSpan();
    if (active) {
      active.addEvent(input.name, attrs);
      return;
    }

    // No active span — synthesize one so the event is not silently lost.
    const synthetic = this.tracer.startSpan(`${input.name}.event`);
    synthetic.addEvent(input.name, attrs);
    synthetic.end();
  }

  recordMetric(input: MetricInput): void {
    let histogram = this.histograms.get(input.name);
    if (!histogram) {
      histogram = this.meter.createHistogram(input.name, {
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
      });
      this.histograms.set(input.name, histogram);
    }
    histogram.record(input.value, input.attrs ? { ...input.attrs } : undefined);
  }

  /**
   * Flush pending exports and tear down the SDK. Idempotent — safe to
   * call from a graceful-shutdown path that may already have torn the
   * provider down via a different code path.
   */
  async shutdown(): Promise<void> {
    if (this.isShutdown) return;
    this.isShutdown = true;
    const tasks: Array<Promise<void>> = [];
    if (this.ownedTracerProvider) tasks.push(this.ownedTracerProvider.shutdown());
    if (this.ownedMeterProvider) tasks.push(this.ownedMeterProvider.shutdown());
    await Promise.all(tasks);
  }

  /**
   * Test hook: returns the in-memory exporter when constructed with
   * `transport: "in-memory"`. Returns `null` otherwise. Production code
   * should never call this.
   */
  getInMemorySpanExporter(): InMemorySpanExporter | null {
    return this.inMemorySpanExporter;
  }
}

const buildSpanProcessor = (
  transport: NonNullable<OtelTelemetryProviderOptions["transport"]>,
  options: OtelTelemetryProviderOptions,
): { processor: SpanProcessor; inMemoryExporter: InMemorySpanExporter | null } => {
  if (transport === "in-memory") {
    const exporter = options.inMemorySpanExporter ?? new InMemorySpanExporter();
    return { processor: new SimpleSpanProcessor(exporter), inMemoryExporter: exporter };
  }

  if (transport === "otlp-grpc") {
    // The gRPC exporter package is opt-in: we don't list it as a hard
    // dep to keep the install footprint small for the common HTTP case.
    // Operators that pick gRPC must install it alongside this adapter.
    // We resolve it lazily via require so the absence doesn't break HTTP
    // users at construction time.
    const grpcModule = loadOtlpGrpcExporter();
    const exporter = new grpcModule.OTLPTraceExporter({
      ...(options.endpoint !== undefined ? { url: options.endpoint } : {}),
      ...(options.headers ? { headers: { ...options.headers } } : {}),
    });
    return { processor: new BatchSpanProcessor(exporter), inMemoryExporter: null };
  }

  const exporter = new OTLPTraceExporter({
    ...(options.endpoint !== undefined ? { url: options.endpoint } : {}),
    ...(options.headers ? { headers: { ...options.headers } } : {}),
  });
  return { processor: new BatchSpanProcessor(exporter), inMemoryExporter: null };
};

const buildMetricReader = (
  transport: NonNullable<OtelTelemetryProviderOptions["transport"]>,
  options: OtelTelemetryProviderOptions,
): MetricReader | null => {
  if (transport === "in-memory") return null;

  if (transport === "otlp-grpc") {
    const grpcModule = loadOtlpGrpcMetricExporter();
    const exporter = new grpcModule.OTLPMetricExporter({
      ...(options.endpoint !== undefined ? { url: options.endpoint } : {}),
      ...(options.headers ? { headers: { ...options.headers } } : {}),
    });
    return new PeriodicExportingMetricReader({
      exporter,
      ...(options.metricExportIntervalMillis !== undefined
        ? { exportIntervalMillis: options.metricExportIntervalMillis }
        : {}),
    });
  }

  const exporter = new OTLPMetricExporter({
    ...(options.endpoint !== undefined ? { url: options.endpoint } : {}),
    ...(options.headers ? { headers: { ...options.headers } } : {}),
  });
  return new PeriodicExportingMetricReader({
    exporter,
    ...(options.metricExportIntervalMillis !== undefined
      ? { exportIntervalMillis: options.metricExportIntervalMillis }
      : {}),
  });
};

/**
 * Translate an OTel `SpanContext` into the orcs `SpanContext` shape. We
 * keep only the two ID fields the orcs interface exposes; trace flags +
 * trace state stay inside OTel.
 */
const toOrcsSpanContext = (apiSpan: ApiSpan): SpanContext => {
  const ctx = apiSpan.spanContext();
  return { traceId: ctx.traceId, spanId: ctx.spanId };
};

// gRPC exporter packages are opt-in; we resolve them via a runtime
// require so consumers that stick with HTTP don't need them installed.
type OtlpGrpcTraceModule = {
  OTLPTraceExporter: new (config?: {
    url?: string;
    headers?: Record<string, string>;
  }) => import("@opentelemetry/sdk-trace-base").SpanExporter;
};

type OtlpGrpcMetricModule = {
  OTLPMetricExporter: new (config?: {
    url?: string;
    headers?: Record<string, string>;
  }) => import("@opentelemetry/sdk-metrics").PushMetricExporter;
};

// `createRequire` against this module's URL gives us a synchronous
// resolver into the host's node_modules without coupling the adapter
// to either gRPC exporter at install time. The HTTP path is the
// supported default; gRPC is opt-in.
const grpcRequire = createRequire(import.meta.url);

const loadOtlpGrpcExporter = (): OtlpGrpcTraceModule => {
  try {
    return grpcRequire("@opentelemetry/exporter-trace-otlp-grpc") as OtlpGrpcTraceModule;
  } catch (cause) {
    throw new Error(
      "OtelTelemetryProvider: transport 'otlp-grpc' requires the optional dependency '@opentelemetry/exporter-trace-otlp-grpc'. Install it alongside this adapter.",
      { cause },
    );
  }
};

const loadOtlpGrpcMetricExporter = (): OtlpGrpcMetricModule => {
  try {
    return grpcRequire("@opentelemetry/exporter-metrics-otlp-grpc") as OtlpGrpcMetricModule;
  } catch (cause) {
    throw new Error(
      "OtelTelemetryProvider: transport 'otlp-grpc' requires the optional dependency '@opentelemetry/exporter-metrics-otlp-grpc'. Install it alongside this adapter.",
      { cause },
    );
  }
};
