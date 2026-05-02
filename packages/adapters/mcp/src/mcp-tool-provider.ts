import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { InvokeFailure, InvokeInput, Result, Tool, ToolProvider } from "@orcs-to/core";
import { err, ok } from "@orcs-to/core";
import type { OrgId, ToolId } from "@orcs-to/core";
import { ClientRegistry } from "./client-registry.js";
import type { McpToolProviderDeps, ToolsRow } from "./config.js";
import { SchemaValidator } from "./schema-validator.js";

/**
 * Stable timestamp used for synthetic live MCP tool descriptors. Live
 * tools have no canonical `createdAt`/`updatedAt`; using the epoch keeps
 * the rows hashable and avoids touching real time.
 */
const EPOCH = new Date(0);

const VIRTUAL_PREFIX = "mcp:";

/**
 * MCP-backed `ToolProvider`. Connects to one or more MCP servers, merges
 * their `tools/list` output with the org's `tools` rows, and validates
 * `invoke` input against the tool's stored JSON Schema before forwarding
 * the call.
 *
 * Tenancy is enforced through the injected `ToolsRepository`, which is
 * expected to wrap every read in `withTenant`. Live MCP tools are
 * surfaced under each requesting org's namespace by construction.
 */
export class McpToolProvider implements ToolProvider {
  private readonly registry: ClientRegistry;
  private readonly validator = new SchemaValidator();
  private readonly deps: McpToolProviderDeps;

  constructor(deps: McpToolProviderDeps) {
    this.deps = deps;
    this.registry = new ClientRegistry(deps.servers, deps.clientIdentity);
  }

  async list(input: {
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Tool[]> {
    throwIfAborted(input.signal);

    const dbRows = await this.deps.repository.listToolsForOrg({
      orgId: input.orgId,
      ...(input.signal ? { signal: input.signal } : {}),
    });
    const fromDb = dbRows.filter((r) => r.protocol === "mcp").map((row) => rowToTool(row));

    const liveTools = await this.collectLiveTools(input.orgId, input.signal);

    // DB tools take precedence on id conflicts.
    const byId = new Map<string, Tool>();
    for (const tool of liveTools) byId.set(tool.id, tool);
    for (const tool of fromDb) byId.set(tool.id, tool);
    return [...byId.values()];
  }

  async describe(input: {
    readonly toolId: ToolId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<Tool, "not-found" | "tenancy-denied">> {
    throwIfAborted(input.signal);

    const dbRow = await this.deps.repository.findToolById({
      orgId: input.orgId,
      toolId: input.toolId,
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (dbRow) {
      if (dbRow.protocol !== "mcp") {
        // Same id surfaced through the wrong adapter — treat as not-found
        // so the caller queries the right ToolProvider.
        return err("not-found");
      }
      return ok(rowToTool(dbRow));
    }

    const virtual = await this.findLiveTool(input.toolId, input.orgId, input.signal);
    if (virtual) return ok(virtual);
    return err("not-found");
  }

  async invoke(input: InvokeInput): Promise<Result<unknown, InvokeFailure>> {
    if (input.signal?.aborted) {
      return err({ kind: "tool-error", details: "aborted" });
    }

    const dbRow = await this.deps.repository.findToolById({
      orgId: input.orgId,
      toolId: input.toolId,
      ...(input.signal ? { signal: input.signal } : {}),
    });

    let serverName: string;
    let toolName: string;
    let schemaJson: string;
    let fingerprint: string;

    if (dbRow) {
      if (dbRow.protocol !== "mcp") {
        return err({ kind: "tool-not-found" });
      }
      serverName = dbRow.endpoint;
      toolName = dbRow.name;
      schemaJson = dbRow.schema;
      fingerprint = dbRow.updatedAt.toISOString();
    } else {
      const live = await this.findLiveTool(input.toolId, input.orgId, input.signal);
      if (!live) {
        return err({ kind: "tool-not-found" });
      }
      const parsed = parseVirtualId(live.id);
      if (!parsed) return err({ kind: "tool-not-found" });
      serverName = parsed.serverName;
      toolName = parsed.toolName;
      schemaJson = live.schema;
      fingerprint = `virtual:${live.id}:${schemaJson.length}`;
    }

    const validationError = this.validator.validate({
      toolId: input.toolId,
      schemaJson,
      fingerprint,
      value: input.input,
    });
    if (validationError !== null) {
      return err({ kind: "schema-violation", details: validationError });
    }

    let client: Client;
    try {
      client = await this.registry.getClient(serverName);
    } catch (error) {
      return err({
        kind: "tool-error",
        details: `failed to connect to ${serverName}: ${describeError(error)}`,
      });
    }

    try {
      const callOptions: { signal?: AbortSignal } = {};
      if (input.signal) callOptions.signal = input.signal;
      const result = await client.callTool(
        {
          name: toolName,
          arguments: toArguments(input.input),
        },
        undefined,
        callOptions,
      );
      if (result.isError) {
        return err({
          kind: "tool-error",
          details: stringifyContent(result.content) || "tool reported error",
        });
      }
      return ok({
        content: result.content,
        ...(result.structuredContent !== undefined
          ? { structuredContent: result.structuredContent }
          : {}),
      });
    } catch (error) {
      // Drop the cached client so the next call reconnects.
      await this.registry.evict(serverName);
      return err({ kind: "tool-error", details: describeError(error) });
    }
  }

  /** Close all open MCP client connections. Intended for graceful shutdown. */
  async close(): Promise<void> {
    await this.registry.close();
  }

  private async collectLiveTools(orgId: OrgId, signal?: AbortSignal): Promise<readonly Tool[]> {
    const out: Tool[] = [];
    for (const name of this.registry.serverNames()) {
      throwIfAborted(signal);
      let client: Client;
      try {
        client = await this.registry.getClient(name);
      } catch {
        // Skip the server on connection failure — list() must remain
        // resilient even if one of N servers is down.
        continue;
      }
      try {
        const callOptions: { signal?: AbortSignal } = {};
        if (signal) callOptions.signal = signal;
        const list = await client.listTools(undefined, callOptions);
        for (const t of list.tools) {
          out.push(liveToolToDescriptor(name, orgId, t));
        }
      } catch {
        await this.registry.evict(name);
      }
    }
    return out;
  }

  private async findLiveTool(
    toolId: string,
    orgId: OrgId,
    signal?: AbortSignal,
  ): Promise<Tool | null> {
    const parsed = parseVirtualId(toolId);
    if (!parsed) return null;
    if (!this.registry.hasServer(parsed.serverName)) return null;

    let client: Client;
    try {
      client = await this.registry.getClient(parsed.serverName);
    } catch {
      return null;
    }
    try {
      const callOptions: { signal?: AbortSignal } = {};
      if (signal) callOptions.signal = signal;
      const list = await client.listTools(undefined, callOptions);
      const match = list.tools.find((t) => t.name === parsed.toolName);
      if (!match) return null;
      return liveToolToDescriptor(parsed.serverName, orgId, match);
    } catch {
      await this.registry.evict(parsed.serverName);
      return null;
    }
  }
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error("aborted");
  }
};

const describeError = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "unknown error";
  }
};

const toArguments = (input: unknown): Record<string, unknown> | undefined => {
  if (input === undefined || input === null) return undefined;
  if (typeof input === "object" && !Array.isArray(input)) {
    return input as Record<string, unknown>;
  }
  // MCP `arguments` is an object; wrap primitives to keep the call shape valid.
  return { value: input };
};

const stringifyContent = (content: unknown): string => {
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (block && typeof block === "object" && "type" in block) {
      const blockObj = block as Record<string, unknown>;
      if (blockObj["type"] === "text" && typeof blockObj["text"] === "string") {
        parts.push(blockObj["text"]);
      }
    }
  }
  return parts.join("\n");
};

const rowToTool = (row: ToolsRow): Tool => ({
  id: row.id as ToolId,
  orgId: row.orgId as OrgId,
  name: row.name,
  description: row.description,
  protocol: row.protocol,
  endpoint: row.endpoint,
  schema: row.schema,
  riskClass: row.riskClass,
  credentialId: (row.credentialId ?? null) as Tool["credentialId"],
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

type LiveTool = {
  readonly name: string;
  readonly description?: string | undefined;
  readonly inputSchema: unknown;
};

const liveToolToDescriptor = (serverName: string, orgId: OrgId, tool: LiveTool): Tool => {
  const schema =
    tool.inputSchema && typeof tool.inputSchema === "object"
      ? JSON.stringify(tool.inputSchema)
      : '{"type":"object"}';
  return {
    id: `${VIRTUAL_PREFIX}${serverName}:${tool.name}` as ToolId,
    orgId,
    name: tool.name,
    description: tool.description ?? "",
    protocol: "mcp",
    endpoint: serverName,
    schema,
    riskClass: "external",
    credentialId: null,
    createdAt: EPOCH,
    updatedAt: EPOCH,
  };
};

const parseVirtualId = (id: string): { serverName: string; toolName: string } | null => {
  if (!id.startsWith(VIRTUAL_PREFIX)) return null;
  const rest = id.slice(VIRTUAL_PREFIX.length);
  const idx = rest.indexOf(":");
  if (idx <= 0 || idx === rest.length - 1) return null;
  return {
    serverName: rest.slice(0, idx),
    toolName: rest.slice(idx + 1),
  };
};
