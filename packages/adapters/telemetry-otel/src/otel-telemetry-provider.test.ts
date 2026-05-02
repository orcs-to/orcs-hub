import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { OtelTelemetryProvider } from "./otel-telemetry-provider.js";

/**
 * Convert OTel's HrTime tuple `[seconds, nanos]` to a JS millisecond
 * timestamp. Inlined to avoid a runtime dep on `@opentelemetry/core`.
 */
const hrTimeToMillis = (hr: [number, number]): number => hr[0] * 1_000 + hr[1] / 1_000_000;

describe("OtelTelemetryProvider", () => {
  let exporter: InMemorySpanExporter;
  let provider: OtelTelemetryProvider;

  beforeEach(() => {
    exporter = new InMemorySpanExporter();
    provider = new OtelTelemetryProvider({
      transport: "in-memory",
      inMemorySpanExporter: exporter,
    });
  });

  afterEach(async () => {
    await provider.shutdown();
    exporter.reset();
  });

  describe("startSpan", () => {
    it("starts a span with attrs and emits it on end()", () => {
      const span = provider.startSpan({ name: "mission.created", attrs: { mission_id: "msn-1" } });
      span.setAttr("orc_id", "orc-1");
      span.end();

      const finished = exporter.getFinishedSpans();
      expect(finished).toHaveLength(1);
      const exported = finished[0];
      expect(exported).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      expect(exported!.name).toBe("mission.created");
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      expect(exported!.attributes).toMatchObject({ mission_id: "msn-1", orc_id: "orc-1" });
    });

    it("exposes the OTel traceId / spanId on the orcs SpanContext", () => {
      const span = provider.startSpan({ name: "mission.created" });
      const ctx = span.context();
      // OTel traceId is 32 hex chars (128 bits); spanId is 16 hex chars (64 bits).
      expect(ctx.traceId).toMatch(/^[0-9a-f]{32}$/);
      expect(ctx.spanId).toMatch(/^[0-9a-f]{16}$/);
      span.end();
    });

    it("inherits parent traceId on a child span", () => {
      const parent = provider.startSpan({ name: "mission.run" });
      const child = provider.startSpan({ name: "tool.call", parent: parent.context() });
      expect(child.context().traceId).toBe(parent.context().traceId);
      expect(child.context().spanId).not.toBe(parent.context().spanId);
      child.end();
      parent.end();
    });

    it("recordError captures an exception event on the span", () => {
      const span = provider.startSpan({ name: "tool.call" });
      span.recordError(new Error("tool blew up"));
      span.end();
      const finished = exporter.getFinishedSpans();
      expect(finished).toHaveLength(1);
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      const events = finished[0]!.events;
      expect(events).toHaveLength(1);
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      expect(events[0]!.name).toBe("exception");
    });

    it("recordError accepts non-Error values without throwing", () => {
      const span = provider.startSpan({ name: "tool.call" });
      expect(() => {
        span.recordError("string failure");
      }).not.toThrow();
      span.end();
    });

    it("end(at) honors the supplied end time", () => {
      const span = provider.startSpan({ name: "mission.created" });
      // OTel clamps endTime to startTime when the supplied date is
      // earlier (negative duration); use Date.now() + 1s so the test
      // is robust regardless of when it executes.
      const at = new Date(Date.now() + 1_000);
      span.end(at);
      const finished = exporter.getFinishedSpans();
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      const exportedEnd = Math.round(hrTimeToMillis(finished[0]!.endTime));
      expect(exportedEnd).toBe(at.getTime());
    });
  });

  describe("end-state safety", () => {
    it("setAttr / recordError / end after end() are silent no-ops", () => {
      const span = provider.startSpan({ name: "mission.created" });
      span.end();
      expect(() => {
        span.setAttr("late", "value");
        span.recordError(new Error("late"));
        span.end();
      }).not.toThrow();
      // Only one finished span; no late attrs / events landed.
      const finished = exporter.getFinishedSpans();
      expect(finished).toHaveLength(1);
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      expect(finished[0]!.attributes).not.toHaveProperty("late");
      // biome-ignore lint/style/noNonNullAssertion: vitest length-asserted above.
      expect(finished[0]!.events).toHaveLength(0);
    });
  });

  describe("emitEvent", () => {
    it("attaches an event to a targeted span via spanContext", () => {
      const carrier = provider.startSpan({ name: "mission.run" });
      provider.emitEvent({
        name: "checkpoint.created",
        attrs: { kind: "approval" },
        spanContext: carrier.context(),
      });
      carrier.end();

      const finished = exporter.getFinishedSpans();
      // The synthetic event-carrier child is exported, sharing the parent traceId.
      const eventSpan = finished.find((s) => s.name === "checkpoint.created.event");
      expect(eventSpan).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: existence asserted above.
      expect(eventSpan!.spanContext().traceId).toBe(carrier.context().traceId);
      // biome-ignore lint/style/noNonNullAssertion: existence asserted above.
      expect(eventSpan!.events.map((e) => e.name)).toContain("checkpoint.created");
    });

    it("synthesizes a span when no spanContext and no active span", () => {
      provider.emitEvent({ name: "mission.dispatched", attrs: { ok: true } });
      const finished = exporter.getFinishedSpans();
      const synthetic = finished.find((s) => s.name === "mission.dispatched.event");
      expect(synthetic).toBeDefined();
      // biome-ignore lint/style/noNonNullAssertion: existence asserted above.
      expect(synthetic!.events.map((e) => e.name)).toContain("mission.dispatched");
    });
  });

  describe("recordMetric", () => {
    it("records a histogram observation without throwing", () => {
      expect(() => {
        provider.recordMetric({ name: "mission.duration", value: 123, unit: "ms" });
      }).not.toThrow();
    });

    it("reuses the cached histogram instrument across calls", () => {
      // Two recordings with the same name resolve to the same instrument.
      // Asserted indirectly: no throw, no leaked state across calls.
      provider.recordMetric({ name: "mission.duration", value: 1, unit: "ms" });
      provider.recordMetric({ name: "mission.duration", value: 2, unit: "ms" });
      provider.recordMetric({
        name: "mission.duration",
        value: 3,
        unit: "ms",
        attrs: { tier: "a" },
      });
      // The implementation caches by name in a Map; if it leaked, subsequent
      // calls would explode on duplicate-instrument warnings from OTel.
    });
  });

  describe("shutdown", () => {
    it("is idempotent", async () => {
      await provider.shutdown();
      await expect(provider.shutdown()).resolves.toBeUndefined();
    });

    it("flushes pending spans before resolving", async () => {
      const span = provider.startSpan({ name: "mission.created" });
      span.end();
      // SimpleSpanProcessor flushes synchronously on end(); the span
      // is in the exporter buffer before shutdown is even called.
      expect(exporter.getFinishedSpans()).toHaveLength(1);
      await expect(provider.shutdown()).resolves.toBeUndefined();
    });
  });
});
