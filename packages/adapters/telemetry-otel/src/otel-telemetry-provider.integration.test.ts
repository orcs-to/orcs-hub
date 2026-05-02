import { describe, expect, it } from "vitest";

import { OtelTelemetryProvider } from "./otel-telemetry-provider.js";

const collectorUrl = process.env["ORCS_OTEL_COLLECTOR_URL"];

describe.runIf(collectorUrl !== undefined)("OtelTelemetryProvider (integration)", () => {
  it("exports a span over OTLP-HTTP to the configured collector", async () => {
    // The contract here is intentionally narrow: the SDK's exporter must
    // not throw when shipping spans to a real endpoint, and the provider
    // must shut down cleanly. Asserting on the collector's stored data
    // would couple the test to a specific backend implementation.
    const provider = new OtelTelemetryProvider({
      transport: "otlp-http",
      // biome-ignore lint/style/noNonNullAssertion: gated by describe.runIf.
      endpoint: collectorUrl!,
      serviceName: "orcs-otel-integration-test",
    });

    const span = provider.startSpan({ name: "integration.smoke" });
    span.setAttr("test.run_id", String(Date.now()));
    span.end();

    await expect(provider.shutdown()).resolves.toBeUndefined();
  }, 15_000);
});

if (collectorUrl === undefined) {
  describe.skip("OtelTelemetryProvider (integration)", () => {
    it.skip("requires ORCS_OTEL_COLLECTOR_URL to run", () => {
      // Skipped: integration tests need a live OTLP collector. Set
      // ORCS_OTEL_COLLECTOR_URL=https://collector.example/v1/traces to
      // exercise this path.
    });
  });
}
