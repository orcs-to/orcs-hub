---
"@orcs-to/core": minor
---

Initial public release of @orcs-to/core.

- Mission, Receipt, Orc, Clan, Skill, Tool, Sandbox, Checkpoint primitives
- 19 branded ID types with constructor helpers
- Result<T, E> for explicit expected-failure handling
- 9 domain errors rooted in OrcsError
- Eight sacred provider interfaces: RunEngine, SandboxProvider, AgentAdapter, ToolProvider, AuthProvider, BillingProvider, StorageProvider, TelemetryProvider
- Contract test suites for each provider (`run<Provider>Contract(factory)`)
- Reference implementations: NoopRunEngine, NoopSandboxProvider, NoopAgentAdapter, NoopToolProvider, NoopAuthProvider, NoopBillingProvider, MemoryStorageProvider, StdoutTelemetryProvider
