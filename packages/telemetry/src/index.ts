// TelemetryProvider implementations. v0 ships only StdoutTelemetryProvider
// from @orcs-to/core; an OTel-collector-backed provider arrives later.
export { StdoutTelemetryProvider } from "@orcs-to/core";
export type { Span, SpanContext, TelemetryProvider } from "@orcs-to/core";
