import type { AgentEvent, Mission, Orc } from "@orcs-to/core";
import { missionId, orcId, orgId, toolId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import type {
  OpenAIChatCreateParams,
  OpenAIChatCreateRequestOptions,
  OpenAIChatStreamChunk,
  OpenAIClient,
} from "./config.js";
import { OpenRouterAgentAdapter } from "./openrouter-agent-adapter.js";

const aMission = (overrides?: Partial<Mission>): Mission => ({
  id: missionId("msn_test"),
  orgId: orgId("org_test"),
  title: "test",
  objective: "Say hello.",
  context: "",
  constraints: [],
  definitionOfDone: ["A reply is produced."],
  owner: userId("usr_test"),
  assignee: null,
  riskLevel: "low",
  budget: {
    maxSpendUsd: 1,
    maxSandboxSeconds: 60,
    maxToolCalls: 10,
    maxWallClockSeconds: 300,
  },
  deadline: null,
  approvalPolicy: { kind: "auto" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

const anOrc = (overrides?: Partial<Orc>): Orc => ({
  id: orcId("orc_test"),
  orgId: orgId("org_test"),
  name: "test-orc",
  role: "tester",
  runtime: "openai-agents-sdk",
  clanId: null,
  capabilities: [],
  toolIds: [],
  skillIds: [],
  permissions: [],
  memoryScope: "ephemeral",
  costModel: { estimatedCostPerMissionUsd: 0, billingUnit: "fixed" },
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

const collect = async (source: AsyncIterable<AgentEvent>): Promise<ReadonlyArray<AgentEvent>> => {
  const out: AgentEvent[] = [];
  for await (const e of source) out.push(e);
  return out;
};

const clientOf = (
  build: (
    params: OpenAIChatCreateParams,
    options?: OpenAIChatCreateRequestOptions,
  ) => AsyncIterable<OpenAIChatStreamChunk>,
): OpenAIClient => ({
  chat: { completions: { create: (p, o) => build(p, o) } },
});

describe("OpenRouterAgentAdapter", () => {
  describe("capabilities", () => {
    it("advertises the openai-agents-sdk runtime with streaming, cancellation and tool use", () => {
      const client = clientOf(() =>
        (async function* () {
          yield {
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })(),
      );
      const caps = new OpenRouterAgentAdapter({
        apiKey: "k",
        model: "m",
        openai: client,
      }).capabilities();
      expect(caps.runtime).toBe("openai-agents-sdk");
      expect(caps.supportsStreaming).toBe(true);
      expect(caps.supportsCancellation).toBe(true);
      expect(caps.supportsToolUse).toBe(true);
      expect(caps.supportedRiskLevels).toEqual(["low", "medium", "high"]);
    });
  });

  describe("constructor", () => {
    it("throws when apiKey is missing", () => {
      const client = clientOf(() =>
        (async function* () {
          /* noop */
        })(),
      );
      expect(
        () =>
          new OpenRouterAgentAdapter({
            apiKey: "",
            model: "m",
            openai: client,
          }),
      ).toThrow(/apiKey/);
    });

    it("throws when model is missing", () => {
      const client = clientOf(() =>
        (async function* () {
          /* noop */
        })(),
      );
      expect(
        () =>
          new OpenRouterAgentAdapter({
            apiKey: "k",
            model: "",
            openai: client,
          }),
      ).toThrow(/model/);
    });
  });

  describe("dispatch", () => {
    it("forwards mission objective + system prompt and selected model", async () => {
      let capturedParams: OpenAIChatCreateParams | undefined;
      const client = clientOf((params) => {
        capturedParams = params;
        return (async function* () {
          yield {
            choices: [{ index: 0, delta: { content: "hi" }, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })();
      });
      await collect(
        new OpenRouterAgentAdapter({
          apiKey: "k",
          model: "anthropic/claude-3.5-sonnet",
          openai: client,
        }).dispatch({
          mission: aMission({ objective: "Say hello." }),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(capturedParams?.model).toBe("anthropic/claude-3.5-sonnet");
      expect(capturedParams?.stream).toBe(true);
      expect(capturedParams?.messages?.length).toBe(2);
      const sys = capturedParams?.messages?.[0];
      const user = capturedParams?.messages?.[1];
      expect(sys?.role).toBe("system");
      expect(sys?.content).toContain("# Objective");
      expect(sys?.content).toContain("Say hello.");
      expect(user?.role).toBe("user");
      expect(user?.content).toBe("Say hello.");
    });

    it("forwards orc.toolIds as `tools` when non-empty", async () => {
      let captured: OpenAIChatCreateParams | undefined;
      const client = clientOf((params) => {
        captured = params;
        return (async function* () {
          yield {
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })();
      });
      await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc({ toolIds: [toolId("Bash"), toolId("Read")] }),
          sandboxId: null,
        }),
      );
      const tools = captured?.tools;
      expect(tools?.length).toBe(2);
      expect(tools?.[0]?.function.name).toBe("Bash");
      expect(tools?.[1]?.function.name).toBe("Read");
    });

    it("omits `tools` when orc has no allowed tools", async () => {
      let captured: OpenAIChatCreateParams | undefined;
      const client = clientOf((params) => {
        captured = params;
        return (async function* () {
          yield {
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })();
      });
      await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc({ toolIds: [] }),
          sandboxId: null,
        }),
      );
      expect(captured?.tools).toBeUndefined();
    });

    it("yields `completed` on a normal text stream end", async () => {
      const client = clientOf(() =>
        (async function* () {
          yield {
            choices: [{ index: 0, delta: { content: "ok" }, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })(),
      );
      const events = await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      const last = events.at(-1);
      expect(last?.kind).toBe("completed");
      if (last?.kind === "completed") expect(last.finalAnswer).toBe("ok");
    });

    it("yields `failed` with code 'aborted' when the signal is already aborted", async () => {
      const ctrl = new AbortController();
      ctrl.abort();
      const client = clientOf(() =>
        (async function* () {
          yield {
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })(),
      );
      const events = await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
          signal: ctrl.signal,
        }),
      );
      expect(events).toHaveLength(1);
      const f = events[0];
      expect(f?.kind).toBe("failed");
      if (f?.kind === "failed") expect(f.error.code).toBe("aborted");
    });

    it("forwards the caller's AbortSignal as RequestOptions.signal to the SDK", async () => {
      let captured: OpenAIChatCreateRequestOptions | undefined;
      const client = clientOf((_params, options) => {
        captured = options;
        return (async function* () {
          yield {
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })();
      });
      const ctrl = new AbortController();
      await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
          signal: ctrl.signal,
        }),
      );
      expect(captured?.signal).toBe(ctrl.signal);
    });

    it("yields `failed` when client.chat.completions.create throws", async () => {
      const client: OpenAIClient = {
        chat: {
          completions: {
            create: () => {
              throw new Error("boom");
            },
          },
        },
      };
      const events = await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(events).toHaveLength(1);
      const f = events[0];
      expect(f?.kind).toBe("failed");
      if (f?.kind === "failed") expect(f.error.message).toBe("boom");
    });

    it("emits `thought` when the model streams reasoning chunks", async () => {
      const client = clientOf(() =>
        (async function* () {
          yield {
            choices: [
              { index: 0, delta: { reasoning: "I should reply with hello." }, finish_reason: null },
            ],
          } as OpenAIChatStreamChunk;
          yield {
            choices: [{ index: 0, delta: { content: "hello" }, finish_reason: "stop" }],
          } as OpenAIChatStreamChunk;
        })(),
      );
      const events = await collect(
        new OpenRouterAgentAdapter({ apiKey: "k", model: "m", openai: client }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(events.map((e) => e.kind)).toEqual(["thought", "completed"]);
    });
  });
});
