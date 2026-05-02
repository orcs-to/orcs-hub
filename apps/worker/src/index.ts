import { NoopRunEngine, StdoutTelemetryProvider } from "@orcs-to/core";
import type { RunEngine, TelemetryProvider } from "@orcs-to/core";

/**
 * Worker entry. v0 wires reference providers only; the Temporal-backed
 * RunEngine, real SandboxProvider, and adapter dispatch land in later
 * tracks.
 */
const main = (): void => {
  const engine: RunEngine = new NoopRunEngine();
  const telemetry: TelemetryProvider = new StdoutTelemetryProvider();
  const span = telemetry.startSpan({ name: "worker.boot" });
  span.setAttr("engine", "noop");
  span.end();
  void engine;
  console.info("[worker] online — placeholder, no missions consumed yet");
};

main();
