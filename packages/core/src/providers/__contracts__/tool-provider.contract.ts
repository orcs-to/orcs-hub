import { describe, expect, it } from "vitest";
import { missionRunId, orgId, toolId } from "../../types/branded.js";
import { isErr } from "../../types/result.js";
import type { ToolProvider } from "../tool-provider.js";

export const runToolProviderContract = (factory: () => ToolProvider): void => {
  describe("ToolProvider contract", () => {
    it("list returns an array (possibly empty)", async () => {
      const provider = factory();
      const tools = await provider.list({ orgId: orgId("org_test") });
      expect(Array.isArray(tools)).toBe(true);
    });

    it("describe on unknown tool returns not-found or tenancy-denied", async () => {
      const provider = factory();
      const result = await provider.describe({
        toolId: toolId("does-not-exist"),
        orgId: orgId("org_test"),
      });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(["not-found", "tenancy-denied"]).toContain(result.error);
      }
    });

    it("invoke on unknown tool returns tool-not-found", async () => {
      const provider = factory();
      const result = await provider.invoke({
        toolId: toolId("does-not-exist"),
        orgId: orgId("org_test"),
        missionRunId: missionRunId("run_test"),
        input: {},
      });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.kind).toMatch(
          /tool-not-found|permission-denied|schema-violation|tool-error/,
        );
      }
    });
  });
};
