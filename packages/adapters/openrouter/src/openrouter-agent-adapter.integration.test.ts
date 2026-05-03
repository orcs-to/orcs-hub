import type { AgentEvent, Mission, Orc } from "@orcs-to/core";
import { missionId, orcId, orgId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { OpenRouterAgentAdapter } from "./openrouter-agent-adapter.js";

/**
 * Live-API integration test. Skipped by default. Enable by exporting
 * `OPENROUTER_API_KEY=sk-or-...`. Optionally override the model with
 * `ORCS_OPENROUTER_INTEGRATION_MODEL` (defaults to
 * `tencent/hy3-preview:free`, OpenRouter's free reasoning model — cheap
 * and fast).
 *
 * Asserts only that the stream terminates with a non-empty `completed`
 * event. Reasoning models yield `thought` events with the model's
 * chain-of-thought; the assertion stays lax so future free models can
 * substitute without test churn.
 */
const apiKey = process.env["OPENROUTER_API_KEY"];
const model = process.env["ORCS_OPENROUTER_INTEGRATION_MODEL"] ?? "tencent/hy3-preview:free";

const aMission = (): Mission => ({
  id: missionId("msn_integration"),
  orgId: orgId("org_integration"),
  title: "integration",
  objective: "Reply with the single word: hello.",
  context: "Smoke test of the live OpenRouter API.",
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
});

describe.skipIf(!apiKey)("OpenRouterAgentAdapter integration", () => {
  it("runs a tiny live query and terminates with a completed event", async () => {
    const adapter = new OpenRouterAgentAdapter({
      apiKey: apiKey ?? "",
      model,
      httpReferer: "https://github.com/orcs-to/orcs-hub",
      appName: "orcs-integration-test",
    });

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
      if (events.length > 200) break;
    }

    expect(terminal).toBeDefined();
    expect(terminal?.kind).toBe("completed");
    if (terminal?.kind === "completed") {
      expect(terminal.finalAnswer.length).toBeGreaterThan(0);
    }
  }, 60_000);
});
