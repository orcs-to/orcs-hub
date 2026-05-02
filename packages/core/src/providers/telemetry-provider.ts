/**
 * OpenTelemetry-shaped emission. orcs emits the same span/event/metric
 * shape regardless of where the data goes (stdout, Jaeger, hosted backend).
 * Concrete providers translate this contract to OTel SDK calls.
 *
 * Attribute values are constrained to OTel-compatible primitives so that
 * any backend can ingest them without a translation pass.
 */

export type AttrValue = string | number | boolean;
export type Attrs = Readonly<Record<string, AttrValue>>;

export type SpanContext = {
  readonly spanId: string;
  readonly traceId: string;
};

export type SpanInput = {
  readonly name: string;
  readonly attrs?: Attrs;
  readonly parent?: SpanContext;
};

export type TelemetryEventInput = {
  readonly name: string;
  readonly attrs?: Attrs;
  readonly spanContext?: SpanContext;
};

export type MetricInput = {
  readonly name: string;
  readonly value: number;
  readonly unit?: string;
  readonly attrs?: Attrs;
};

/**
 * Active span handle. End-state operations (`setAttr`, `recordError`,
 * `end`) are no-ops once the span is ended; concrete providers may log
 * a warning but must not throw.
 */
export interface Span {
  context(): SpanContext;
  setAttr(key: string, value: AttrValue): void;
  recordError(error: unknown): void;
  end(at?: Date): void;
}

export interface TelemetryProvider {
  startSpan(input: SpanInput): Span;
  emitEvent(input: TelemetryEventInput): void;
  recordMetric(input: MetricInput): void;
}
