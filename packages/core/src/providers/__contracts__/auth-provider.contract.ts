import { describe, expect, it } from "vitest";
import { orgId, userId } from "../../types/branded.js";
import { isErr } from "../../types/result.js";
import type { AuthProvider } from "../auth-provider.js";

export const runAuthProviderContract = (factory: () => AuthProvider): void => {
  describe("AuthProvider contract", () => {
    it("resolveSession on a bogus token returns invalid/expired/revoked", async () => {
      const provider = factory();
      const result = await provider.resolveSession({ token: "obviously-not-real" });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(["invalid", "expired", "revoked"]).toContain(result.error);
      }
    });

    it("listMemberships returns an array (possibly empty)", async () => {
      const provider = factory();
      const memberships = await provider.listMemberships({ userId: userId("usr_test") });
      expect(Array.isArray(memberships)).toBe(true);
    });

    it("hasPermission returns a boolean", async () => {
      const provider = factory();
      const allowed = await provider.hasPermission({
        userId: userId("usr_test"),
        orgId: orgId("org_test"),
        action: "read",
        resource: "mission/m1",
      });
      expect(typeof allowed).toBe("boolean");
    });
  });
};
