/**
 * Each no-op (or in-memory) reference implementation runs against its
 * own contract suite as a self-test. This proves the contracts are
 * implementable and gives Phase 4+ tracks a known-good template to
 * imitate when writing real adapters.
 */

import { runAgentAdapterContract } from "./__contracts__/agent-adapter.contract.js";
import { runAuthProviderContract } from "./__contracts__/auth-provider.contract.js";
import { runBillingProviderContract } from "./__contracts__/billing-provider.contract.js";
import { runRunEngineContract } from "./__contracts__/run-engine.contract.js";
import { runSandboxProviderContract } from "./__contracts__/sandbox-provider.contract.js";
import { runStorageProviderContract } from "./__contracts__/storage-provider.contract.js";
import { runTelemetryProviderContract } from "./__contracts__/telemetry-provider.contract.js";
import { runToolProviderContract } from "./__contracts__/tool-provider.contract.js";
import { MemoryStorageProvider } from "./__noop__/memory-storage-provider.js";
import { NoopAgentAdapter } from "./__noop__/noop-agent-adapter.js";
import { NoopAuthProvider } from "./__noop__/noop-auth-provider.js";
import { NoopBillingProvider } from "./__noop__/noop-billing-provider.js";
import { NoopRunEngine } from "./__noop__/noop-run-engine.js";
import { NoopSandboxProvider } from "./__noop__/noop-sandbox-provider.js";
import { NoopToolProvider } from "./__noop__/noop-tool-provider.js";
import { StdoutTelemetryProvider } from "./__noop__/stdout-telemetry-provider.js";

runRunEngineContract(() => new NoopRunEngine());
runSandboxProviderContract(() => new NoopSandboxProvider());
runAgentAdapterContract(() => new NoopAgentAdapter());
runToolProviderContract(() => new NoopToolProvider());
runAuthProviderContract(() => new NoopAuthProvider());
runBillingProviderContract(() => new NoopBillingProvider());
runStorageProviderContract(() => new MemoryStorageProvider());
runTelemetryProviderContract(() => new StdoutTelemetryProvider());
