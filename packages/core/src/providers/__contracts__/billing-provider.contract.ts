import { describe, expect, it } from "vitest";
import { missionId, missionRunId, orgId } from "../../types/branded.js";
import type { BillingProvider } from "../billing-provider.js";
import { aMission } from "./fixtures.js";

export const runBillingProviderContract = (factory: () => BillingProvider): void => {
  describe("BillingProvider contract", () => {
    it("record completes without throwing on a valid event", async () => {
      const provider = factory();
      await provider.record({
        orgId: orgId("org_test"),
        missionId: missionId("msn_test"),
        missionRunId: missionRunId("run_test"),
        kind: "model-tokens-input",
        units: 100,
        costUsd: 0.01,
        at: new Date(),
      });
    });

    it("spend returns a SpendSummary with non-negative values", async () => {
      const provider = factory();
      const summary = await provider.spend({
        orgId: orgId("org_test"),
        from: new Date(0),
        to: new Date(),
      });
      expect(summary.totalUsd).toBeGreaterThanOrEqual(0);
      expect(summary.eventCount).toBeGreaterThanOrEqual(0);
    });

    it("enforceBudget returns a Result", async () => {
      const provider = factory();
      const result = await provider.enforceBudget({ mission: aMission() });
      expect(typeof result.ok).toBe("boolean");
    });
  });
};
