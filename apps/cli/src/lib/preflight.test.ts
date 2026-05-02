import { describe, expect, it } from "vitest";
import { type PreflightProbes, formatPreflightFailure, runPreflight } from "./preflight.js";

const probes = (overrides: Partial<PreflightProbes>): PreflightProbes => ({
  nodeVersion: () => "22.10.0",
  dockerReachable: async () => true,
  pnpmAvailable: async () => true,
  ...overrides,
});

describe("runPreflight", () => {
  it("returns ok when all probes succeed", async () => {
    const result = await runPreflight({ requirePnpm: true, probes: probes({}) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.dockerReachable).toBe(true);
      expect(result.value.pnpmAvailable).toBe(true);
    }
  });

  it("rejects Node < 22", async () => {
    const result = await runPreflight({
      requirePnpm: false,
      probes: probes({ nodeVersion: () => "20.10.0" }),
    });
    expect(result).toEqual({
      ok: false,
      error: { kind: "node-too-old", found: "20.10.0", required: ">=22" },
    });
  });

  it("rejects when Docker is unreachable", async () => {
    const result = await runPreflight({
      requirePnpm: false,
      probes: probes({ dockerReachable: async () => false }),
    });
    expect(result).toEqual({ ok: false, error: { kind: "docker-unreachable" } });
  });

  it("does not require pnpm in registry-pull mode", async () => {
    const result = await runPreflight({
      requirePnpm: false,
      probes: probes({ pnpmAvailable: async () => false }),
    });
    expect(result.ok).toBe(true);
  });

  it("requires pnpm in workspace-build mode", async () => {
    const result = await runPreflight({
      requirePnpm: true,
      probes: probes({ pnpmAvailable: async () => false }),
    });
    expect(result).toEqual({ ok: false, error: { kind: "pnpm-required-but-missing" } });
  });
});

describe("formatPreflightFailure", () => {
  it("produces a human message for every failure kind", () => {
    expect(formatPreflightFailure({ kind: "docker-unreachable" })).toMatch(/Docker/);
    expect(
      formatPreflightFailure({ kind: "node-too-old", found: "20.0.0", required: ">=22" }),
    ).toMatch(/Node/);
    expect(formatPreflightFailure({ kind: "pnpm-required-but-missing" })).toMatch(/pnpm/);
  });
});
