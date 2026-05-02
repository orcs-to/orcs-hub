import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

/**
 * MCP server connection descriptor.
 *
 * Two transports are supported in v0:
 * - `stdio`: spawn a child process and talk to it over stdin/stdout
 * - `in-memory`: use an `InMemoryTransport` instance (test-only).
 */
export type McpServerConfig =
  | {
      readonly name: string;
      readonly transport: "stdio";
      readonly command: string;
      readonly args?: readonly string[];
      readonly env?: Readonly<Record<string, string>>;
      readonly cwd?: string;
    }
  | {
      readonly name: string;
      readonly transport: "in-memory";
      /** Pre-built transport from `InMemoryTransport.createLinkedPair()`. */
      readonly clientTransport: Transport;
    };

/**
 * Identity advertised by the MCP `Client` during the initialize handshake.
 * Defaults to `@orcs-to/adapter-mcp` if unspecified.
 */
export type McpClientIdentity = {
  readonly name: string;
  readonly version: string;
};

/**
 * Minimum interface needed against `@orcs-to/db`. The adapter accepts the
 * concrete `OrcsDb` shape from `@orcs-to/db` in production, but unit tests
 * substitute a tiny in-memory implementation that mirrors the same
 * `withTenant` + select shape.
 */
export type ToolsRow = {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly description: string;
  readonly protocol: "mcp" | "http" | "cli" | "local";
  readonly endpoint: string;
  readonly schema: string;
  readonly riskClass: "safe" | "caution" | "external" | "dangerous";
  readonly credentialId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

/**
 * The DB-shaped surface the adapter actually uses. Production callers pass
 * an `@orcs-to/db` `OrcsDb` instance; tests pass a stub with the same
 * methods. Tenancy enforcement is implemented inside `listToolsForOrg` /
 * `findToolById` (the production impl wraps a `withTenant` call).
 */
export type ToolsRepository = {
  listToolsForOrg(input: {
    readonly orgId: string;
    readonly signal?: AbortSignal;
  }): Promise<readonly ToolsRow[]>;

  findToolById(input: {
    readonly orgId: string;
    readonly toolId: string;
    readonly signal?: AbortSignal;
  }): Promise<ToolsRow | null>;
};

export type McpToolProviderDeps = {
  readonly repository: ToolsRepository;
  readonly servers: readonly McpServerConfig[];
  readonly clientIdentity?: McpClientIdentity;
};
