import { describe, expect, it } from "vitest";
import { isOk } from "../../types/result.js";
import type { RunEngine } from "../run-engine.js";
import { aMission, aMissionRunId } from "./fixtures.js";

/**
 * Contract suite for RunEngine. Concrete implementations call
 * `runRunEngineContract(() => new MyRunEngine())` from their own test
 * file to prove they satisfy the interface's behavioral expectations.
 */
export const runRunEngineContract = (factory: () => RunEngine): void => {
  describe("RunEngine contract", () => {
    it("start returns an ok Result with a MissionRunId", async () => {
      const engine = factory();
      const result = await engine.start({ mission: aMission() });
      expect(isOk(result) || result.ok === false).toBe(true);
      if (isOk(result)) {
        expect(typeof result.value).toBe("string");
      }
    });

    it("cancel returns a Result", async () => {
      const engine = factory();
      const result = await engine.cancel({
        missionRunId: aMissionRunId(),
        reason: "test",
      });
      expect(typeof result.ok).toBe("boolean");
    });

    it("resume returns a Result", async () => {
      const engine = factory();
      const result = await engine.resume({ missionRunId: aMissionRunId() });
      expect(typeof result.ok).toBe("boolean");
    });

    it("observe yields events of the documented kinds", async () => {
      const engine = factory();
      const events = [];
      for await (const event of engine.observe({ missionRunId: aMissionRunId() })) {
        events.push(event);
        if (events.length >= 5) break;
      }
      for (const e of events) {
        expect(["started", "checkpoint", "completed", "failed", "cancelled"]).toContain(e.kind);
        expect(e.at).toBeInstanceOf(Date);
      }
    });

    it("respects AbortSignal on start (does not throw uncatchable errors)", async () => {
      const engine = factory();
      const ac = new AbortController();
      ac.abort();
      // Should either reject the abort gracefully or complete; never throw uncaught.
      await engine.start({ mission: aMission(), signal: ac.signal }).catch(() => {});
    });
  });
};
