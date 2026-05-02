---
"@orcs-to/adapter-mcp": minor
---

Initial real implementation of the MCP-backed `ToolProvider`.

- `McpToolProvider` connects to one or more MCP servers (stdio + in-memory transports), maintains a lazy connection cache, and reconnects on transport error.
- `list({ orgId })` merges the org's `tools` rows from `@orcs-to/db` (filtered to `protocol = "mcp"`) with the live `tools/list` output of every connected server. DB rows take precedence on id conflicts. Live tools surface under the virtual id `mcp:<server>:<tool-name>`.
- `describe` and `invoke` resolve through the same DB + virtual-id lookup. `invoke` validates input against the tool's stored JSON Schema with `ajv` + `ajv-formats` before forwarding the call, and returns `Result<unknown, InvokeFailure>` per the `@orcs-to/core` contract.
- `AbortSignal` is plumbed through `Client.callTool` / `Client.listTools` so mission cancellation cancels in-flight tool calls.
- Tenancy is enforced by the injected `ToolsRepository`. The shipped `DrizzleToolsRepository` wraps every read in `withTenant(...)`.
- Passes `runToolProviderContract` from `@orcs-to/core`.
- Integration test boots an in-process `McpServer` exposing an `echo` tool. Skip with `ORCS_SKIP_MCP_INTEGRATION=1`.
