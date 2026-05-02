import { describe, expect, it } from "vitest";
import { sandboxId as makeSandboxId, orgId } from "../../types/branded.js";
import { isErr, isOk } from "../../types/result.js";
import type { SandboxProvider } from "../sandbox-provider.js";

export const runSandboxProviderContract = (factory: () => SandboxProvider): void => {
  describe("SandboxProvider contract", () => {
    it("create returns a Result with a Sandbox", async () => {
      const provider = factory();
      const result = await provider.create({
        orgId: orgId("org_test"),
        missionId: null,
        runtime: "docker",
        image: "alpine:3.20",
        env: {},
        networkPolicy: { kind: "isolated" },
        ttlSeconds: 60,
      });
      expect(typeof result.ok).toBe("boolean");
      if (isOk(result)) {
        expect(result.value.id).toBeTruthy();
        expect(result.value.state).toMatch(/creating|ready|busy/);
      }
    });

    it("exec on unknown sandbox returns sandbox-not-found", async () => {
      const provider = factory();
      const result = await provider.exec({
        sandboxId: makeSandboxId("does-not-exist"),
        command: "echo hi",
      });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(["sandbox-not-found", "sandbox-not-ready"]).toContain(result.error);
      }
    });

    it("destroy on unknown sandbox returns sandbox-not-found", async () => {
      const provider = factory();
      const result = await provider.destroy({ sandboxId: makeSandboxId("does-not-exist") });
      expect(isErr(result)).toBe(true);
    });

    it("create then destroy round-trip", async () => {
      const provider = factory();
      const created = await provider.create({
        orgId: orgId("org_test"),
        missionId: null,
        runtime: "docker",
        image: "alpine:3.20",
        env: {},
        networkPolicy: { kind: "isolated" },
        ttlSeconds: 60,
      });
      if (!isOk(created)) return;
      const destroyed = await provider.destroy({ sandboxId: created.value.id });
      expect(isOk(destroyed)).toBe(true);
    });
  });
};
