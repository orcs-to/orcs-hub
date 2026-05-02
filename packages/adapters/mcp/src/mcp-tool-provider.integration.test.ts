import { missionRunId, orgId, toolId } from "@orcs-to/core";
import { isErr, isOk } from "@orcs-to/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryToolsRepository } from "./in-memory-tools-repository.js";
import { McpToolProvider } from "./mcp-tool-provider.js";
import { type StubMcpServer, startStubMcpServer } from "./test/in-process-server.js";

const skip = process.env["ORCS_SKIP_MCP_INTEGRATION"] === "1";

describe.skipIf(skip)("McpToolProvider integration", () => {
  let stub: StubMcpServer;
  let provider: McpToolProvider;
  let repo: InMemoryToolsRepository;

  beforeEach(async () => {
    stub = await startStubMcpServer();
    repo = new InMemoryToolsRepository();
    provider = new McpToolProvider({
      repository: repo,
      servers: [
        {
          name: "stub",
          transport: "in-memory",
          clientTransport: stub.clientTransport,
        },
      ],
    });
  });

  afterEach(async () => {
    await provider.close();
    await stub.stop();
  });

  it("list merges live MCP tools under the requesting org", async () => {
    const tools = await provider.list({ orgId: orgId("org_a") });
    expect(tools).toHaveLength(1);
    const echo = tools[0];
    expect(echo?.id).toBe("mcp:stub:echo");
    expect(echo?.name).toBe("echo");
    expect(echo?.protocol).toBe("mcp");
    expect(echo?.endpoint).toBe("stub");
    expect(echo?.orgId).toBe("org_a");
  });

  it("list also surfaces DB tools alongside live tools and dedupes by id", async () => {
    repo.add({
      id: "mcp:stub:echo",
      orgId: "org_a",
      name: "echo",
      description: "echo (db override)",
      protocol: "mcp",
      endpoint: "stub",
      schema: JSON.stringify({
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
      }),
      riskClass: "safe",
      credentialId: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });

    const tools = await provider.list({ orgId: orgId("org_a") });
    expect(tools).toHaveLength(1);
    expect(tools[0]?.description).toBe("echo (db override)");
    expect(tools[0]?.riskClass).toBe("safe");
  });

  it("describe by virtual id returns the live tool descriptor", async () => {
    const result = await provider.describe({
      toolId: toolId("mcp:stub:echo"),
      orgId: orgId("org_a"),
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.name).toBe("echo");
    }
  });

  it("describe by unknown virtual id returns not-found", async () => {
    const result = await provider.describe({
      toolId: toolId("mcp:stub:does-not-exist"),
      orgId: orgId("org_a"),
    });
    expect(isErr(result)).toBe(true);
  });

  it("invoke succeeds with valid input and returns the tool result", async () => {
    const result = await provider.invoke({
      toolId: toolId("mcp:stub:echo"),
      orgId: orgId("org_a"),
      missionRunId: missionRunId("run_1"),
      input: { message: "hello", count: 2 },
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const value = result.value as {
        content: ReadonlyArray<{ type: string; text?: string }>;
      };
      expect(value.content[0]?.type).toBe("text");
      expect(value.content[0]?.text).toBe("hello hello");
    }
  });

  it("invoke rejects input that violates the live tool schema", async () => {
    const result = await provider.invoke({
      toolId: toolId("mcp:stub:echo"),
      orgId: orgId("org_a"),
      missionRunId: missionRunId("run_1"),
      input: { count: 1 }, // missing required `message`
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.kind).toBe("schema-violation");
      if (result.error.kind === "schema-violation") {
        expect(result.error.details).toMatch(/message/);
      }
    }
  });

  it("invoke honors a pre-aborted signal", async () => {
    const ctl = new AbortController();
    ctl.abort();
    const result = await provider.invoke({
      toolId: toolId("mcp:stub:echo"),
      orgId: orgId("org_a"),
      missionRunId: missionRunId("run_1"),
      input: { message: "x" },
      signal: ctl.signal,
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.kind).toBe("tool-error");
    }
  });

  it("invoke returns tool-not-found for an unknown tool id", async () => {
    const result = await provider.invoke({
      toolId: toolId("mcp:stub:nope"),
      orgId: orgId("org_a"),
      missionRunId: missionRunId("run_1"),
      input: {},
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.kind).toBe("tool-not-found");
    }
  });

  it("invoke routes through a DB-stored tool when the row exists", async () => {
    repo.add({
      id: "echo-db",
      orgId: "org_a",
      name: "echo",
      description: "echo via db",
      protocol: "mcp",
      endpoint: "stub",
      schema: JSON.stringify({
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
      }),
      riskClass: "safe",
      credentialId: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });

    const result = await provider.invoke({
      toolId: toolId("echo-db"),
      orgId: orgId("org_a"),
      missionRunId: missionRunId("run_1"),
      input: { message: "from-db" },
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      const value = result.value as {
        content: ReadonlyArray<{ type: string; text?: string }>;
      };
      expect(value.content[0]?.text).toBe("from-db");
    }
  });

  it("describe enforces tenancy via the repository", async () => {
    repo.add({
      id: "tool_only_a",
      orgId: "org_a",
      name: "echo",
      description: "",
      protocol: "mcp",
      endpoint: "stub",
      schema: '{"type":"object"}',
      riskClass: "safe",
      credentialId: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    });

    const cross = await provider.describe({
      toolId: toolId("tool_only_a"),
      orgId: orgId("org_b"),
    });
    expect(isErr(cross)).toBe(true);
  });
});
