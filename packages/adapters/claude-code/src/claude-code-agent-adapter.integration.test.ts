import type { AgentEvent, Mission, Orc } from "@orcs-to/core";
import { missionId, orcId, orgId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { ClaudeCodeAgentAdapter } from "./claude-code-agent-adapter.js";
import type { ClaudeAgentSdk, SdkMessage } from "./config.js";

/**
 * Live-API integration test. Skipped by default. Enable by exporting
 * `ANTHROPIC_API_KEY=sk-...` (the SDK reads it directly from the
 * environment). The test imports the real SDK lazily so the package
 * compiles and unit tests run even when the SDK's runtime isn't
 * exercised.
 *
 * We deliberately keep the prompt tiny ("say hello in one word") to
 * keep the test cheap and fast; the assertion is just that the stream
 * terminates with a non-empty `completed` event.
 */
const hasApiKey = Boolean(process.env["ANTHROPIC_API_KEY"]);

const aMission = (): Mission => ({
  id: missionId("msn_integration"),
  orgId: orgId("org_integration"),
  title: "integration",
  objective: "Say hello in exactly one word.",
  context: "Smoke test of the live Claude Agent SDK.",
  constraints: ["Reply with a single word."],
  definitionOfDone: ["A non-empty reply is produced."],
  owner: userId("usr_integration"),
  assignee: null,
  riskLevel: "low",
  budget: {
    maxSpendUsd: 1,
    maxSandboxSeconds: 60,
    maxToolCalls: 1,
    maxWallClockSeconds: 60,
  },
  deadline: null,
  approvalPolicy: { kind: "auto" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const anOrc = (): Orc => ({
  id: orcId("orc_integration"),
  orgId: orgId("org_integration"),
  name: "integration-orc",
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
});

describe.skipIf(!hasApiKey)("ClaudeCodeAgentAdapter integration", () => {
  it("runs a tiny live query and terminates with a completed event", async () => {
    // Wrap the real SDK's `query` so its broader type (mutable arrays,
    // streaming-input prompts) narrows to our minimal `ClaudeAgentSdk`.
    const sdkModule = (await import("@anthropic-ai/claude-agent-sdk")) as unknown as {
      readonly query: (params: {
        prompt: string;
        options?: {
          systemPrompt?: string;
          allowedTools?: string[];
          abortController?: AbortController;
          model?: string;
        };
      }) => AsyncIterable<SdkMessage>;
    };
    const sdk: ClaudeAgentSdk = {
      query: ({ prompt, options }) =>
        sdkModule.query({
          prompt,
          options: {
            ...(options?.systemPrompt !== undefined ? { systemPrompt: options.systemPrompt } : {}),
            ...(options?.allowedTools ? { allowedTools: [...options.allowedTools] } : {}),
            ...(options?.abortController ? { abortController: options.abortController } : {}),
            ...(options?.model !== undefined ? { model: options.model } : {}),
          },
        }),
    };
    const adapter = new ClaudeCodeAgentAdapter({ sdk });

    const events: AgentEvent[] = [];
    let terminal: AgentEvent | undefined;
    for await (const e of adapter.dispatch({
      mission: aMission(),
      orc: anOrc(),
      sandboxId: null,
    })) {
      events.push(e);
      if (e.kind === "completed" || e.kind === "failed") {
        terminal = e;
        break;
      }
      if (events.length > 50) break;
    }

    expect(terminal).toBeDefined();
    expect(terminal?.kind).toBe("completed");
    if (terminal?.kind === "completed") {
      expect(terminal.finalAnswer.length).toBeGreaterThan(0);
    }
  }, 60_000);
});
