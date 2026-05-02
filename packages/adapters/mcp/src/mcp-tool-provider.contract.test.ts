import { runToolProviderContract } from "@orcs-to/core";
import { InMemoryToolsRepository } from "./in-memory-tools-repository.js";
import { McpToolProvider } from "./mcp-tool-provider.js";

runToolProviderContract(
  () =>
    new McpToolProvider({
      repository: new InMemoryToolsRepository(),
      servers: [],
    }),
);
