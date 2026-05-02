import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { z } from "zod";

export type StubMcpServer = {
  readonly clientTransport: Transport;
  readonly server: McpServer;
  stop: () => Promise<void>;
};

/**
 * Boot a tiny in-process MCP server exposing a single `echo` tool. The
 * tool accepts `{ message: string, count?: number }` and returns the
 * message echoed `count` times (default 1).
 *
 * Returns the linked client transport (pass it to `McpToolProvider` via
 * the `in-memory` server config) and a `stop()` for teardown.
 */
export const startStubMcpServer = async (): Promise<StubMcpServer> => {
  const server = new McpServer({ name: "stub-mcp-server", version: "0.0.1" });

  server.registerTool(
    "echo",
    {
      description: "Echo a message a configurable number of times.",
      inputSchema: {
        message: z.string(),
        count: z.number().int().positive().optional(),
      },
    },
    async ({ message, count }) => {
      const repeats = count ?? 1;
      return {
        content: [
          {
            type: "text" as const,
            text: Array.from({ length: repeats }, () => message).join(" "),
          },
        ],
      };
    },
  );

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);

  return {
    clientTransport,
    server,
    stop: async () => {
      await server.close();
    },
  };
};
