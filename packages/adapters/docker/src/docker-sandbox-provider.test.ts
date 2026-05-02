import { isOk, orgId, runSandboxProviderContract } from "@orcs-to/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DockerSandboxProvider } from "./docker-sandbox-provider.js";

const skip = process.env["ORCS_SKIP_DOCKER_INTEGRATION"] === "1";
const integrationDescribe = skip ? describe.skip : describe;

const TEST_IMAGE = "alpine:3.20";

integrationDescribe("DockerSandboxProvider (real Docker)", () => {
  // Track providers across tests so we can clean up containers if a
  // test fails between create and destroy.
  const providers: DockerSandboxProvider[] = [];
  const trackedSandboxIds: { provider: DockerSandboxProvider; id: ReturnType<typeof Object> }[] =
    [];

  beforeAll(async () => {
    // Sanity: the contract suite expects the test image to be pullable.
    // If Docker isn't reachable, fail loud here rather than per-case.
    const probe = new DockerSandboxProvider();
    const created = await probe.create({
      orgId: orgId("org_probe"),
      missionId: null,
      runtime: "docker",
      image: TEST_IMAGE,
      env: {},
      networkPolicy: { kind: "isolated" },
      ttlSeconds: 30,
    });
    expect(isOk(created)).toBe(true);
    if (isOk(created)) {
      await probe.destroy({ sandboxId: created.value.id });
    }
  }, 120_000);

  afterEach(async () => {
    for (const { provider, id } of trackedSandboxIds) {
      try {
        await provider.destroy({ sandboxId: id as never });
      } catch {
        // ignore
      }
    }
    trackedSandboxIds.length = 0;
    providers.length = 0;
  });

  describe("contract suite", () => {
    runSandboxProviderContract(() => {
      const provider = new DockerSandboxProvider();
      providers.push(provider);
      return provider;
    });
  });

  it("exec captures stdout and exit code from a real container", async () => {
    const provider = new DockerSandboxProvider();
    providers.push(provider);
    const created = await provider.create({
      orgId: orgId("org_test"),
      missionId: null,
      runtime: "docker",
      image: TEST_IMAGE,
      env: { ORCS_TEST: "yes" },
      networkPolicy: { kind: "isolated" },
      ttlSeconds: 60,
    });
    expect(isOk(created)).toBe(true);
    if (!isOk(created)) return;
    trackedSandboxIds.push({ provider, id: created.value.id });

    const result = await provider.exec({
      sandboxId: created.value.id,
      command: "echo hello && echo err 1>&2 && exit 0",
    });

    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.exitCode).toBe(0);
    expect(result.value.stdout).toContain("hello");
    expect(result.value.stderr).toContain("err");
  });

  it("upload/download round-trips a small file", async () => {
    const provider = new DockerSandboxProvider();
    providers.push(provider);
    const created = await provider.create({
      orgId: orgId("org_test"),
      missionId: null,
      runtime: "docker",
      image: TEST_IMAGE,
      env: {},
      networkPolicy: { kind: "isolated" },
      ttlSeconds: 60,
    });
    expect(isOk(created)).toBe(true);
    if (!isOk(created)) return;
    trackedSandboxIds.push({ provider, id: created.value.id });

    const payload = new TextEncoder().encode("orcs-receipt\n");
    const uploaded = await provider.upload({
      sandboxId: created.value.id,
      path: "/tmp/orcs.txt",
      content: payload,
    });
    expect(isOk(uploaded)).toBe(true);

    const downloaded = await provider.download({
      sandboxId: created.value.id,
      path: "/tmp/orcs.txt",
    });
    expect(isOk(downloaded)).toBe(true);
    if (!isOk(downloaded)) return;
    expect(new TextDecoder().decode(downloaded.value)).toBe("orcs-receipt\n");
  });
});

describe("DockerSandboxProvider (no docker)", () => {
  it("module loads without docker daemon", () => {
    const provider = new DockerSandboxProvider();
    expect(provider).toBeInstanceOf(DockerSandboxProvider);
  });
});
