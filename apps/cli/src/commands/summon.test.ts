import { describe, expect, it, vi } from "vitest";
import type { DemoMissionInput, DemoMissionResult } from "../lib/demo-mission.js";
import type { ComposePsRow } from "../lib/docker-cli.js";
import { type Result, ok } from "../lib/result.js";
import { type SummonDeps, runSummon } from "./summon.js";

const healthyRows: readonly ComposePsRow[] = [
  { service: "postgres", state: "running", health: "healthy" },
  { service: "temporal", state: "running", health: "healthy" },
  { service: "minio", state: "running", health: "healthy" },
  { service: "jaeger", state: "running", health: "healthy" },
  { service: "api", state: "running", health: "healthy" },
  { service: "worker", state: "running", health: null },
  { service: "web", state: "running", health: "healthy" },
];

const buildDeps = (overrides: Partial<SummonDeps> = {}): SummonDeps => ({
  isWorkspace: () => true,
  runPreflight: vi.fn(async () =>
    ok({ nodeVersion: "22.10.0", dockerReachable: true, pnpmAvailable: true } as const),
  ),
  writeFile: vi.fn(async () => undefined),
  dockerCompose: vi.fn(async () => ({}) as never),
  waitHealthy: vi.fn(async () => ({ status: "healthy" as const, rows: healthyRows })),
  runMigrations: vi.fn(async () => undefined),
  bootstrapUser: vi.fn(async () =>
    ok({ email: "demo@orcs.to", password: "abc123def456ghij", alreadyExisted: false }),
  ),
  openInBrowser: vi.fn(async () => "skipped" as const),
  log: vi.fn(),
  processEnv: () => ({}),
  runDemoMission: vi.fn(
    async (_input: DemoMissionInput): Promise<Result<DemoMissionResult, never>> =>
      ok({ kind: "skipped-no-key" as const }),
  ),
  ...overrides,
});

describe("runSummon (dry-run)", () => {
  it("walks the full sequence and returns the credentials", async () => {
    const deps = buildDeps();
    const result = await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.mode).toBe("workspace-build");
      expect(result.value.credentials.email).toBe("demo@orcs.to");
      expect(result.value.composeFile.endsWith("docker-compose.orcs.yml")).toBe(true);
    }
    expect(deps.writeFile).toHaveBeenCalledOnce();
    expect(deps.runMigrations).toHaveBeenCalledOnce();
    expect(deps.bootstrapUser).toHaveBeenCalledOnce();
  });

  it("invokes docker compose build then up in workspace-build mode", async () => {
    const calls: string[][] = [];
    const dockerCompose: SummonDeps["dockerCompose"] = async (args) => {
      calls.push([...args]);
      return {} as never;
    };
    const deps = buildDeps({ dockerCompose });
    await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(calls).toEqual(expect.arrayContaining([["build"], ["up", "-d"]]));
  });

  it("uses registry-pull mode when not in the workspace", async () => {
    const deps = buildDeps({ isWorkspace: () => false });
    const result = await runSummon(
      { yes: true, noBrowser: true, cwd: "/tmp/some-user-project" },
      deps,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.mode).toBe("registry-pull");
    }
  });

  it("returns a preflight failure when Docker is unreachable", async () => {
    const deps = buildDeps({
      runPreflight: vi.fn(async () => ({
        ok: false as const,
        error: { kind: "docker-unreachable" as const },
      })),
    });
    const result = await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("preflight");
    }
  });

  it("returns a wait-timeout failure when services do not become healthy", async () => {
    const deps = buildDeps({
      waitHealthy: vi.fn(async () => ({ status: "timeout" as const, missing: ["api"] })),
    });
    const result = await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("wait-timeout");
    }
  });
});

describe("runSummon demo-mission flow", () => {
  const buildDemoMock = () =>
    vi.fn(
      async (_input: DemoMissionInput): Promise<Result<DemoMissionResult, never>> =>
        ok({ kind: "skipped-no-key" as const }),
    );

  it("invokes runDemoMission when --demo-mission is explicit", async () => {
    const runDemoMission = buildDemoMock();
    const deps = buildDeps({ runDemoMission });
    await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub", demoMission: "yes" }, deps);
    expect(runDemoMission).toHaveBeenCalledOnce();
    const call = runDemoMission.mock.calls[0]?.[0];
    expect(call?.apiBaseUrl).toBe("http://localhost:3001");
    expect(call?.webBaseUrl).toBe("http://localhost:3000");
    expect(call?.credentials.email).toBe("demo@orcs.to");
  });

  it("auto-runs the demo when an OPENROUTER_API_KEY is in the env and no flag is set", async () => {
    const runDemoMission = buildDemoMock();
    const deps = buildDeps({
      runDemoMission,
      processEnv: () => ({ OPENROUTER_API_KEY: "sk-or-test" }),
    });
    await runSummon(
      { yes: true, noBrowser: true, cwd: "/tmp/orcs-hub", demoMission: "default" },
      deps,
    );
    expect(runDemoMission).toHaveBeenCalledOnce();
  });

  it("auto-runs the demo when ANTHROPIC_API_KEY is in the env", async () => {
    const runDemoMission = buildDemoMock();
    const deps = buildDeps({
      runDemoMission,
      processEnv: () => ({ ANTHROPIC_API_KEY: "sk-ant-test" }),
    });
    await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(runDemoMission).toHaveBeenCalledOnce();
  });

  it("does not run the demo when --no-demo-mission overrides an env-set key", async () => {
    const runDemoMission = buildDemoMock();
    const deps = buildDeps({
      runDemoMission,
      processEnv: () => ({ OPENROUTER_API_KEY: "sk-or-test" }),
    });
    await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub", demoMission: "no" }, deps);
    expect(runDemoMission).not.toHaveBeenCalled();
  });

  it("does not run the demo by default when no env key is present", async () => {
    const runDemoMission = buildDemoMock();
    const deps = buildDeps({ runDemoMission, processEnv: () => ({}) });
    await runSummon({ yes: true, noBrowser: true, cwd: "/tmp/orcs-hub" }, deps);
    expect(runDemoMission).not.toHaveBeenCalled();
  });
});
