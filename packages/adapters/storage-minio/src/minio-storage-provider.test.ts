import {
  type ArtifactId,
  artifactId,
  isErr,
  isOk,
  missionRunId,
  orgId,
  runStorageProviderContract,
} from "@orcs-to/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MinioStorageProvider } from "./minio-storage-provider.js";
import { type StorageTestEnv, startStorageTestEnv } from "./test/setup.js";

const skip = process.env["ORCS_SKIP_STORAGE_INTEGRATION"] === "1";
const integrationDescribe = skip ? describe.skip : describe;

integrationDescribe("MinioStorageProvider (real MinIO + Postgres)", () => {
  let env: StorageTestEnv;

  beforeAll(async () => {
    env = await startStorageTestEnv();
  }, 240_000);

  afterAll(async () => {
    if (env) await env.stop();
  });

  describe("contract suite", () => {
    runStorageProviderContract(
      () =>
        new MinioStorageProvider(
          { db: env.db, s3: env.s3 },
          { bucket: env.bucket, ensureBucket: true },
        ),
    );
  });

  describe("adapter-specific cases", () => {
    it("sign returns a presigned URL whose response body matches the put body", async () => {
      const provider = new MinioStorageProvider(
        { db: env.db, s3: env.s3 },
        { bucket: env.bucket, ensureBucket: true },
      );
      const body = new TextEncoder().encode("presigned-roundtrip");
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "presigned.txt",
        contentType: "text/plain",
        body,
      });

      const signed = await provider.sign({
        artifactId: stored.id,
        orgId: orgId("org_a"),
        ttlSeconds: 60,
      });
      expect(isOk(signed)).toBe(true);
      if (!isOk(signed)) return;

      const fetched = await fetch(signed.value.url);
      expect(fetched.status).toBe(200);
      const downloaded = new Uint8Array(await fetched.arrayBuffer());
      expect(new TextDecoder().decode(downloaded)).toBe("presigned-roundtrip");
      expect(signed.value.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it("sign with mismatched orgId returns tenancy-denied / not-found (RLS-hidden)", async () => {
      const provider = new MinioStorageProvider(
        { db: env.db, s3: env.s3 },
        { bucket: env.bucket, ensureBucket: true },
      );
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "tenant.txt",
        contentType: "text/plain",
        body: new TextEncoder().encode("tenant"),
      });
      const signed = await provider.sign({
        artifactId: stored.id,
        orgId: orgId("org_b"),
        ttlSeconds: 60,
      });
      expect(isErr(signed)).toBe(true);
    });

    it("delete removes the object so subsequent get returns not-found", async () => {
      const provider = new MinioStorageProvider(
        { db: env.db, s3: env.s3 },
        { bucket: env.bucket, ensureBucket: true },
      );
      const stored = await provider.put({
        orgId: orgId("org_a"),
        missionRunId: missionRunId("run_test"),
        filename: "to-delete.txt",
        contentType: "text/plain",
        body: new TextEncoder().encode("bye"),
      });
      const deleted = await provider.delete({
        artifactId: stored.id,
        orgId: orgId("org_a"),
      });
      expect(isOk(deleted)).toBe(true);

      const got = await provider.get({
        artifactId: stored.id,
        orgId: orgId("org_a"),
      });
      expect(isErr(got)).toBe(true);
      if (isErr(got)) {
        expect(got.error).toBe("not-found");
      }
    });

    it("get on a never-stored id returns not-found", async () => {
      const provider = new MinioStorageProvider(
        { db: env.db, s3: env.s3 },
        { bucket: env.bucket, ensureBucket: true },
      );
      const result = await provider.get({
        artifactId: artifactId("art-never-existed-aaaa") as ArtifactId,
        orgId: orgId("org_a"),
      });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toBe("not-found");
      }
    });

    it("put honors AbortSignal and rejects after abort", async () => {
      const provider = new MinioStorageProvider(
        { db: env.db, s3: env.s3 },
        { bucket: env.bucket, ensureBucket: true },
      );
      const controller = new AbortController();
      controller.abort();
      await expect(
        provider.put({
          orgId: orgId("org_a"),
          missionRunId: missionRunId("run_test"),
          filename: "aborted.txt",
          contentType: "text/plain",
          body: new TextEncoder().encode("never"),
          signal: controller.signal,
        }),
      ).rejects.toBeDefined();
    });
  });
});

describe("MinioStorageProvider (no docker)", () => {
  it("module loads without external services", () => {
    expect(MinioStorageProvider).toBeTypeOf("function");
  });
});
