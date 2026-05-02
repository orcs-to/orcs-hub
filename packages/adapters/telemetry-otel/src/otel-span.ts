import type { Span as ApiSpan } from "@opentelemetry/api";

import type { AttrValue, Span, SpanContext } from "@orcs-to/core";

/**
 * orcs `Span` that proxies to an underlying OpenTelemetry span. End-state
 * mutations (`setAttr`, `recordError`, `end`) are silent no-ops once
 * `end()` has fired — matches the contract guarantee in the
 * `TelemetryProvider` interface and mirrors `StdoutSpan`.
 */
export class OtelSpan implements Span {
  private ended = false;

  constructor(
    private readonly inner: ApiSpan,
    private readonly _context: SpanContext,
  ) {}

  context(): SpanContext {
    return this._context;
  }

  setAttr(key: string, value: AttrValue): void {
    if (this.ended) return;
    this.inner.setAttribute(key, value);
  }

  recordError(error: unknown): void {
    if (this.ended) return;
    if (error instanceof Error) {
      this.inner.recordException(error);
      return;
    }
    // recordException accepts Exception = string | { name?, message?, code?, stack? } | Error.
    // For arbitrary unknowns, stringify into a message-bearing shape so the
    // exporter still sees something useful.
    this.inner.recordException({ message: String(error) });
  }

  end(at?: Date): void {
    if (this.ended) return;
    this.ended = true;
    this.inner.end(at);
  }
}
