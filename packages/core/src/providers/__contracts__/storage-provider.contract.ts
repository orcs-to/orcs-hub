import { describe, expect, it } from "vitest";
import { artifactId, missionRunId, orgId } from "../../types/branded.js";
import { isErr, isOk } from "../../types/result.js";
import type { StorageProvider } from "../storage-provider.js";

export const runStorageProviderContract = (factory: () => StorageProvider): void => {
  describe("StorageProvider contract", () => {
    it("put returns a StoredArtifact with hash and size", async () => {
      const provider = factory();
      const body = new TextEncoder().encode("hello");
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "hello.txt",
        contentType: "text/plain",
        body,
      });
      expect(stored.sizeBytes).toBe(body.byteLength);
      expect(stored.sha256).toMatch(/^[a-f0-9]{64}$/);
    });

    it("get on unknown id returns not-found", async () => {
      const provider = factory();
      const result = await provider.get({
        artifactId: artifactId("does-not-exist"),
        orgId: orgId("org_a"),
      });
      expect(isErr(result)).toBe(true);
    });

    it("get with mismatched orgId returns tenancy-denied", async () => {
      const provider = factory();
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "x",
        contentType: "text/plain",
        body: new Uint8Array([1, 2, 3]),
      });
      const result = await provider.get({
        artifactId: stored.id,
        orgId: orgId("org_b"),
      });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toBe("tenancy-denied");
      }
    });

    it("put then get round-trip", async () => {
      const provider = factory();
      const body = new TextEncoder().encode("round-trip");
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "rt.txt",
        contentType: "text/plain",
        body,
      });
      const got = await provider.get({ artifactId: stored.id, orgId: orgId("org_a") });
      expect(isOk(got)).toBe(true);
      if (isOk(got)) {
        expect(new TextDecoder().decode(got.value.body)).toBe("round-trip");
      }
    });
  });
};
