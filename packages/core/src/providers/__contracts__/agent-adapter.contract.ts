import { describe, expect, it } from "vitest";
import type { AgentAdapter, AgentEvent } from "../agent-adapter.js";
import { aMission, anOrc } from "./fixtures.js";

export const runAgentAdapterContract = (factory: () => AgentAdapter): void => {
  describe("AgentAdapter contract", () => {
    it("capabilities returns a fully-populated descriptor", () => {
      const adapter = factory();
      const caps = adapter.capabilities();
      expect(typeof caps.runtime).toBe("string");
      expect(typeof caps.supportsStreaming).toBe("boolean");
      expect(typeof caps.supportsCancellation).toBe("boolean");
      expect(typeof caps.supportsToolUse).toBe("boolean");
      expect(Array.isArray(caps.supportedRiskLevels)).toBe(true);
    });

    it("dispatch yields events of the documented kinds", async () => {
      const adapter = factory();
      const events: AgentEvent[] = [];
      for await (const event of adapter.dispatch({
        mission: aMission(),
        orc: anOrc(),
        sandboxId: null,
      })) {
        events.push(event);
        if (events.length >= 20) break;
      }
      for (const e of events) {
        expect([
          "thought",
          "tool-call",
          "tool-result",
          "artifact",
          "checkpoint-requested",
          "completed",
          "failed",
        ]).toContain(e.kind);
        expect(e.at).toBeInstanceOf(Date);
      }
    });

    it("dispatch terminates with completed or failed when no signal aborts", async () => {
      const adapter = factory();
      let terminal: AgentEvent | undefined;
      for await (const event of adapter.dispatch({
        mission: aMission(),
        orc: anOrc(),
        sandboxId: null,
      })) {
        if (event.kind === "completed" || event.kind === "failed") {
          terminal = event;
          break;
        }
      }
      expect(terminal).toBeDefined();
    });
  });
};
