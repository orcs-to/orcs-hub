import { describe, expect, it, vi } from "vitest";
import type {
  ApiClient,
  CreateMissionInput,
  MissionResponse,
  ReceiptResponse,
  StartMissionResponse,
} from "./api-client.js";
import { detectAgentKey, runDemoMission, shouldRunDemoMission } from "./demo-mission.js";
import { ok } from "./result.js";

const buildMission = (status: MissionResponse["status"]): MissionResponse => ({
  id: "msn_abc",
  status,
  title: "Hello, orcs",
});

const buildReceipt = (overrides: Partial<ReceiptResponse> = {}): ReceiptResponse => ({
  id: "rcp_1",
  missionId: "msn_abc",
  missionRunId: "run_1",
  plan: ["greet"],
  finalAnswer: "hello!",
  costs: {
    tokensIn: 5,
    tokensOut: 3,
    toolCalls: 0,
    sandboxSeconds: 1,
    storageBytes: 0,
    totalUsd: 0.0001,
  },
  risks: [],
  ...overrides,
});

const buildClient = (
  overrides: Partial<{
    signIn: ApiClient["signIn"];
    createMission: ApiClient["createMission"];
    startMission: ApiClient["startMission"];
    getMissionSequence: readonly MissionResponse["status"][];
    getReceipt: ApiClient["getReceipt"];
  }> = {},
): { client: ApiClient; getMissionCalls: { id: string }[] } => {
  const sequence = overrides.getMissionSequence ?? ["succeeded"];
  let pollIdx = 0;
  const getMissionCalls: { id: string }[] = [];

  const client: ApiClient = {
    signIn: overrides.signIn ?? (async () => ok({ cookie: "s=1" })),
    createMission: overrides.createMission ?? (async () => ok(buildMission("draft"))),
    startMission:
      overrides.startMission ??
      (async () => ok({ missionRunId: "run_1", status: "running" } as StartMissionResponse)),
    getMission: async (id: string) => {
      getMissionCalls.push({ id });
      const status = sequence[Math.min(pollIdx, sequence.length - 1)] ?? "running";
      pollIdx += 1;
      return ok(buildMission(status));
    },
    getReceipt: overrides.getReceipt ?? (async () => ok(buildReceipt())),
  };
  return { client, getMissionCalls };
};

const noSleep = async () => undefined;

describe("detectAgentKey", () => {
  it("returns null when neither key is set", () => {
    expect(detectAgentKey({})).toBeNull();
  });
  it("prefers OPENROUTER_API_KEY over ANTHROPIC_API_KEY", () => {
    expect(detectAgentKey({ OPENROUTER_API_KEY: "k1", ANTHROPIC_API_KEY: "k2" })).toBe(
      "openrouter",
    );
  });
  it("returns anthropic when only ANTHROPIC_API_KEY is set", () => {
    expect(detectAgentKey({ ANTHROPIC_API_KEY: "k2" })).toBe("anthropic");
  });
  it("treats empty strings as unset", () => {
    expect(detectAgentKey({ OPENROUTER_API_KEY: "", ANTHROPIC_API_KEY: "" })).toBeNull();
  });
});

describe("shouldRunDemoMission", () => {
  it("--no-demo-mission always wins", () => {
    expect(shouldRunDemoMission({ flag: true, noFlag: true, env: {} })).toBe(false);
    expect(
      shouldRunDemoMission({
        flag: true,
        noFlag: true,
        env: { OPENROUTER_API_KEY: "k" },
      }),
    ).toBe(false);
  });
  it("--demo-mission flag forces the demo even without a key", () => {
    expect(shouldRunDemoMission({ flag: true, noFlag: false, env: {} })).toBe(true);
  });
  it("auto-on when an agent key is present", () => {
    expect(
      shouldRunDemoMission({
        flag: undefined,
        noFlag: false,
        env: { OPENROUTER_API_KEY: "k" },
      }),
    ).toBe(true);
    expect(
      shouldRunDemoMission({
        flag: undefined,
        noFlag: false,
        env: { ANTHROPIC_API_KEY: "k" },
      }),
    ).toBe(true);
  });
  it("auto-off when no flag and no key", () => {
    expect(shouldRunDemoMission({ flag: undefined, noFlag: false, env: {} })).toBe(false);
    expect(shouldRunDemoMission({ flag: false, noFlag: false, env: {} })).toBe(false);
  });
});

describe("runDemoMission", () => {
  const baseInput = {
    apiBaseUrl: "http://localhost:3001",
    webBaseUrl: "http://localhost:3000",
    credentials: { email: "demo@orcs.to", password: "pw" },
    log: vi.fn(),
    sleep: noSleep,
  };

  it("skips with a hint when no agent key is set", async () => {
    const log = vi.fn();
    const result = await runDemoMission({
      ...baseInput,
      env: {},
      log,
      client: buildClient().client,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.kind).toBe("skipped-no-key");
    }
    const lines = log.mock.calls.map((c) => c[0] as string).join("\n");
    expect(lines).toMatch(/skipped/i);
    expect(lines).toMatch(/OPENROUTER_API_KEY/);
    expect(lines).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("runs the full sequence and returns success when the receipt is available", async () => {
    const log = vi.fn();
    const { client, getMissionCalls } = buildClient({
      getMissionSequence: ["running", "running", "succeeded"],
    });
    const result = await runDemoMission({
      ...baseInput,
      env: { OPENROUTER_API_KEY: "sk-or-test" },
      log,
      client,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.kind === "succeeded") {
      expect(result.value.missionId).toBe("msn_abc");
      expect(result.value.finalAnswer).toBe("hello!");
      expect(result.value.totalUsd).toBeCloseTo(0.0001);
    } else {
      throw new Error(`expected succeeded, got ${result.ok ? result.value.kind : "err"}`);
    }
    expect(getMissionCalls.length).toBeGreaterThanOrEqual(1);
    const lines = log.mock.calls.map((c) => c[0] as string).join("\n");
    expect(lines).toMatch(/dispatching/);
    expect(lines).toMatch(/mission id/);
    expect(lines).toMatch(/draft.*running/);
    expect(lines).toMatch(/running.*succeeded/);
    expect(lines).toMatch(/final answer: hello!/);
    expect(lines).toMatch(/http:\/\/localhost:3000\/missions\/msn_abc/);
  });

  it("returns failed when the mission terminates as failed", async () => {
    const log = vi.fn();
    const { client } = buildClient({ getMissionSequence: ["failed"] });
    const result = await runDemoMission({
      ...baseInput,
      env: { OPENROUTER_API_KEY: "k" },
      log,
      client,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.kind === "failed") {
      expect(result.value.status).toBe("failed");
    } else {
      throw new Error(`expected failed, got ${result.ok ? result.value.kind : "err"}`);
    }
  });

  it("returns timed-out when polling exhausts max attempts without a terminal state", async () => {
    const log = vi.fn();
    const { client } = buildClient({ getMissionSequence: ["running"] });
    const result = await runDemoMission({
      ...baseInput,
      env: { ANTHROPIC_API_KEY: "k" },
      log,
      client,
      pollMaxAttempts: 3,
      pollIntervalMs: 1,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.kind === "timed-out") {
      expect(result.value.lastStatus).toBe("running");
    } else {
      throw new Error(`expected timed-out, got ${result.ok ? result.value.kind : "err"}`);
    }
  });

  it("returns api-error and stops when sign-in fails", async () => {
    const { client } = buildClient({
      signIn: async () => ({
        ok: false as const,
        error: { kind: "http-error" as const, status: 401, body: "bad pw" },
      }),
    });
    const log = vi.fn();
    const result = await runDemoMission({
      ...baseInput,
      env: { OPENROUTER_API_KEY: "k" },
      log,
      client,
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.kind === "api-error") {
      expect(result.value.stage).toBe("sign-in");
    } else {
      throw new Error(`expected api-error, got ${result.ok ? result.value.kind : "err"}`);
    }
  });

  it("posts the canned `Hello, orcs` mission body", async () => {
    const captured: { body?: CreateMissionInput } = {};
    const { client } = buildClient({
      createMission: async (body) => {
        captured.body = body;
        return ok(buildMission("draft"));
      },
      getMissionSequence: ["succeeded"],
    });
    await runDemoMission({
      ...baseInput,
      env: { OPENROUTER_API_KEY: "k" },
      log: vi.fn(),
      client,
    });
    expect(captured.body?.title).toBe("Hello, orcs");
    expect(captured.body?.objective).toMatch(/greeting/i);
    expect(captured.body?.approvalPolicy).toEqual({ kind: "auto" });
    expect(captured.body?.budget.maxToolCalls).toBe(0);
    expect(captured.body?.riskLevel).toBe("low");
  });
});
