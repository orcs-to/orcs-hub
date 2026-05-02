import type { AgentEvent, Mission, Orc } from "@orcs-to/core";
import { missionId, orcId, orgId, toolId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { ClaudeCodeAgentAdapter } from "./claude-code-agent-adapter.js";
import type { ClaudeAgentSdk, SdkMessage } from "./config.js";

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
  runtime: "claude-agent-sdk",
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

const sdkOf = (
  build: (params: {
    readonly prompt: string;
    readonly options?: { readonly abortController?: AbortController };
  }) => AsyncIterable<SdkMessage>,
): ClaudeAgentSdk => ({ query: build });

describe("ClaudeCodeAgentAdapter", () => {
  describe("capabilities", () => {
    it("advertises the claude-agent-sdk runtime with streaming, cancellation and tool use", () => {
      const sdk = sdkOf(() =>
        (async function* () {
          yield { type: "result", subtype: "success", result: "" } as SdkMessage;
        })(),
      );
      const caps = new ClaudeCodeAgentAdapter({ sdk }).capabilities();
      expect(caps.runtime).toBe("claude-agent-sdk");
      expect(caps.supportsStreaming).toBe(true);
      expect(caps.supportsCancellation).toBe(true);
      expect(caps.supportsToolUse).toBe(true);
      expect(caps.supportedRiskLevels).toEqual(["low", "medium", "high"]);
    });
  });

  describe("dispatch", () => {
    it("forwards mission objective as the SDK prompt and the system prompt is built", async () => {
      let capturedPrompt = "";
      let capturedSystem: string | undefined;
      const sdk: ClaudeAgentSdk = {
        query: ({ prompt, options }) => {
          capturedPrompt = prompt;
          capturedSystem = options?.systemPrompt;
          return (async function* () {
            yield {
              type: "assistant",
              message: { content: [{ type: "text", text: "hi" }] },
            } as SdkMessage;
            yield { type: "result", subtype: "success", result: "hi" } as SdkMessage;
          })();
        },
      };

      const adapter = new ClaudeCodeAgentAdapter({ sdk });
      await collect(
        adapter.dispatch({
          mission: aMission({ objective: "Say hello." }),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(capturedPrompt).toBe("Say hello.");
      expect(capturedSystem).toContain("# Objective");
      expect(capturedSystem).toContain("Say hello.");
    });

    it("forwards orc.toolIds as allowedTools when non-empty", async () => {
      let capturedAllowed: readonly string[] | undefined;
      const sdk: ClaudeAgentSdk = {
        query: ({ options }) => {
          capturedAllowed = options?.allowedTools;
          return (async function* () {
            yield { type: "result", subtype: "success", result: "" } as SdkMessage;
          })();
        },
      };
      await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc({ toolIds: [toolId("Bash"), toolId("Read")] }),
          sandboxId: null,
        }),
      );
      expect(capturedAllowed).toEqual(["Bash", "Read"]);
    });

    it("omits allowedTools when orc has none", async () => {
      let captured: { readonly allowedTools?: readonly string[] } | undefined;
      const sdk: ClaudeAgentSdk = {
        query: ({ options }) => {
          captured = options as { readonly allowedTools?: readonly string[] };
          return (async function* () {
            yield { type: "result", subtype: "success", result: "" } as SdkMessage;
          })();
        },
      };
      await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc({ toolIds: [] }),
          sandboxId: null,
        }),
      );
      expect(captured?.allowedTools).toBeUndefined();
    });

    it("yields completed when the SDK ends with a success result", async () => {
      const sdk = sdkOf(() =>
        (async function* () {
          yield {
            type: "assistant",
            message: { content: [{ type: "text", text: "ok" }] },
          } as SdkMessage;
          yield {
            type: "result",
            subtype: "success",
            result: "ok",
          } as SdkMessage;
        })(),
      );
      const events = await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      const last = events.at(-1);
      expect(last?.kind).toBe("completed");
      if (last?.kind === "completed") {
        expect(last.finalAnswer).toBe("ok");
      }
    });

    it("yields failed with code 'aborted' when the signal is already aborted", async () => {
      const ctrl = new AbortController();
      ctrl.abort();
      const sdk = sdkOf(() =>
        (async function* () {
          yield { type: "result", subtype: "success", result: "x" } as SdkMessage;
        })(),
      );
      const events = await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
          signal: ctrl.signal,
        }),
      );
      expect(events).toHaveLength(1);
      const failed = events[0];
      expect(failed?.kind).toBe("failed");
      if (failed?.kind === "failed") {
        expect(failed.error.code).toBe("aborted");
      }
    });

    it("aborts the SDK's controller mid-stream when the caller's signal fires", async () => {
      let sdkController: AbortController | undefined;
      const sdk: ClaudeAgentSdk = {
        query: ({ options }) => {
          sdkController = options?.abortController;
          return (async function* () {
            yield {
              type: "assistant",
              message: { content: [{ type: "text", text: "tick" }] },
            } as SdkMessage;
            yield { type: "result", subtype: "success", result: "ok" } as SdkMessage;
          })();
        },
      };
      const ctrl = new AbortController();
      const adapter = new ClaudeCodeAgentAdapter({ sdk });
      const iter = adapter
        .dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
          signal: ctrl.signal,
        })
        [Symbol.asyncIterator]();

      const first = await iter.next();
      expect(first.done).toBe(false);
      ctrl.abort();
      // Drain.
      let done = false;
      while (!done) {
        const next = await iter.next();
        done = next.done === true;
      }
      expect(sdkController?.signal.aborted).toBe(true);
    });

    it("yields failed when sdk.query throws synchronously", async () => {
      const sdk: ClaudeAgentSdk = {
        query: () => {
          throw new Error("boom");
        },
      };
      const events = await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(events).toHaveLength(1);
      const failed = events[0];
      expect(failed?.kind).toBe("failed");
      if (failed?.kind === "failed") {
        expect(failed.error.message).toBe("boom");
      }
    });

    it("translates a tool_use + tool_result round trip", async () => {
      const sdk = sdkOf(() =>
        (async function* () {
          yield {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  id: "toolu_1",
                  name: "Bash",
                  input: { command: "echo hi" },
                },
              ],
            },
          } as SdkMessage;
          yield {
            type: "user",
            message: {
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "toolu_1",
                  content: "hi",
                },
              ],
            },
          } as SdkMessage;
          yield { type: "result", subtype: "success", result: "done" } as SdkMessage;
        })(),
      );
      const events = await collect(
        new ClaudeCodeAgentAdapter({ sdk }).dispatch({
          mission: aMission(),
          orc: anOrc(),
          sandboxId: null,
        }),
      );
      expect(events.map((e) => e.kind)).toEqual(["tool-call", "tool-result", "completed"]);
    });
  });
});
