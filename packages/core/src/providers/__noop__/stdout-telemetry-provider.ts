import type {
  AttrValue,
  MetricInput,
  Span,
  SpanContext,
  SpanInput,
  TelemetryEventInput,
  TelemetryProvider,
} from "../telemetry-provider.js";

let spanCounter = 0;
let traceCounter = 0;

const newId = (prefix: string, n: number): string => `${prefix}-${n.toString(16).padStart(8, "0")}`;

class StdoutSpan implements Span {
  private ended = false;
  private readonly attrs: Record<string, AttrValue> = {};

  constructor(
    private readonly _context: SpanContext,
    private readonly name: string,
  ) {}

  context(): SpanContext {
    return this._context;
  }

  setAttr(key: string, value: AttrValue): void {
    if (this.ended) return;
    this.attrs[key] = value;
  }

  recordError(error: unknown): void {
    if (this.ended) return;
    console.error(`[span:${this._context.spanId}] ${this.name} error`, error);
  }

  end(_at?: Date): void {
    if (this.ended) return;
    this.ended = true;
    console.info(`[span:${this._context.spanId}] ${this.name} end`, this.attrs);
  }
}

/**
 * TelemetryProvider that writes spans/events/metrics to stdout/stderr.
 * Used as the OSS default until a real OTel collector is wired.
 *
 * Span ids and trace ids are monotonic counters, not the OTel spec's
 * 16/32-byte hex format — fine for local debugging, replaced in the
 * real provider.
 */
export class StdoutTelemetryProvider implements TelemetryProvider {
  startSpan(input: SpanInput): Span {
    spanCounter += 1;
    if (!input.parent) traceCounter += 1;
    const context: SpanContext = {
      spanId: newId("span", spanCounter),
      traceId: input.parent ? input.parent.traceId : newId("trace", traceCounter),
    };
    console.info(`[span:${context.spanId}] ${input.name} start`, input.attrs ?? {});
    return new StdoutSpan(context, input.name);
  }

  emitEvent(input: TelemetryEventInput): void {
    console.info(`[event] ${input.name}`, input.attrs ?? {});
  }

  recordMetric(input: MetricInput): void {
    console.info(
      `[metric] ${input.name}=${input.value}${input.unit ? input.unit : ""}`,
      input.attrs ?? {},
    );
  }
}
