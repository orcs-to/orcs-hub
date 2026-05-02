import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { McpClientIdentity, McpServerConfig } from "./config.js";

const DEFAULT_IDENTITY: McpClientIdentity = {
  name: "@orcs-to/adapter-mcp",
  version: "0.0.0",
};

type CacheEntry = {
  readonly client: Client;
  readonly close: () => Promise<void>;
};

/**
 * Lazy connection cache for configured MCP servers. Connections are
 * opened on first use and reused. On transport / protocol error the
 * caller calls `evict` so the next call re-attempts a fresh connect.
 */
export class ClientRegistry {
  private readonly servers: ReadonlyMap<string, McpServerConfig>;
  private readonly identity: McpClientIdentity;
  private readonly clients = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<CacheEntry>>();
  private closed = false;

  constructor(servers: readonly McpServerConfig[], identity?: McpClientIdentity) {
    const map = new Map<string, McpServerConfig>();
    for (const cfg of servers) {
      if (map.has(cfg.name)) {
        throw new Error(`duplicate MCP server name: ${cfg.name}`);
      }
      map.set(cfg.name, cfg);
    }
    this.servers = map;
    this.identity = identity ?? DEFAULT_IDENTITY;
  }

  serverNames(): readonly string[] {
    return [...this.servers.keys()];
  }

  hasServer(name: string): boolean {
    return this.servers.has(name);
  }

  async getClient(name: string): Promise<Client> {
    if (this.closed) {
      throw new Error("client registry is closed");
    }
    const cached = this.clients.get(name);
    if (cached) return cached.client;

    const inFlight = this.inFlight.get(name);
    if (inFlight) {
      const entry = await inFlight;
      return entry.client;
    }

    const cfg = this.servers.get(name);
    if (!cfg) {
      throw new Error(`unknown MCP server: ${name}`);
    }

    const promise = this.connect(cfg);
    this.inFlight.set(name, promise);
    try {
      const entry = await promise;
      this.clients.set(name, entry);
      return entry.client;
    } finally {
      this.inFlight.delete(name);
    }
  }

  async evict(name: string): Promise<void> {
    const cached = this.clients.get(name);
    if (!cached) return;
    this.clients.delete(name);
    try {
      await cached.close();
    } catch {
      /* swallow — eviction is best-effort */
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    const entries = [...this.clients.values()];
    this.clients.clear();
    await Promise.all(
      entries.map(async (entry) => {
        try {
          await entry.close();
        } catch {
          /* swallow */
        }
      }),
    );
  }

  private async connect(cfg: McpServerConfig): Promise<CacheEntry> {
    const client = new Client(this.identity);
    if (cfg.transport === "stdio") {
      const transport = new StdioClientTransport({
        command: cfg.command,
        args: cfg.args ? [...cfg.args] : [],
        ...(cfg.env ? { env: { ...cfg.env } } : {}),
        ...(cfg.cwd ? { cwd: cfg.cwd } : {}),
      });
      await client.connect(transport);
      return {
        client,
        close: async () => {
          await client.close();
        },
      };
    }
    // in-memory
    await client.connect(cfg.clientTransport);
    return {
      client,
      close: async () => {
        await client.close();
      },
    };
  }
}
