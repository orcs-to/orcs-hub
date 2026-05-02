import { describe, expect, it, vi } from "vitest";
import type { TelemetryProvider } from "../telemetry-provider.js";

export const runTelemetryProviderContract = (factory: () => TelemetryProvider): void => {
  describe("TelemetryProvider contract", () => {
    it("startSpan returns a span with a context and end()", () => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      const provider = factory();
      const span = provider.startSpan({ name: "test.span" });
      const ctx = span.context();
      expect(ctx.spanId).toBeTruthy();
      expect(ctx.traceId).toBeTruthy();
      span.setAttr("k", "v");
      span.end();
      vi.restoreAllMocks();
    });

    it("ended span ignores further mutations without throwing", () => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      vi.spyOn(console, "error").mockImplementation(() => {});
      const provider = factory();
      const span = provider.startSpan({ name: "test.span" });
      span.end();
      span.setAttr("k", "v");
      span.recordError(new Error("late"));
      span.end();
      vi.restoreAllMocks();
    });

    it("emitEvent and recordMetric do not throw", () => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      const provider = factory();
      provider.emitEvent({ name: "test.event", attrs: { ok: true } });
      provider.recordMetric({ name: "test.metric", value: 1, unit: "ms" });
      vi.restoreAllMocks();
    });

    it("child span inherits parent traceId", () => {
      vi.spyOn(console, "info").mockImplementation(() => {});
      const provider = factory();
      const parent = provider.startSpan({ name: "parent" });
      const child = provider.startSpan({ name: "child", parent: parent.context() });
      expect(child.context().traceId).toBe(parent.context().traceId);
      expect(child.context().spanId).not.toBe(parent.context().spanId);
      child.end();
      parent.end();
      vi.restoreAllMocks();
    });
  });
};
