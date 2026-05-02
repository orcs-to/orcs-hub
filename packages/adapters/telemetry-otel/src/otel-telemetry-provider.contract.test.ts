import { runTelemetryProviderContract } from "@orcs-to/core";

import { OtelTelemetryProvider } from "./otel-telemetry-provider.js";

runTelemetryProviderContract(() => new OtelTelemetryProvider({ transport: "in-memory" }));
