import { describe, expect, it, vi } from "vitest";
import { type CreateMissionInput, createApiClient } from "./api-client.js";

const sampleMission: CreateMissionInput = {
  title: "Hello, orcs",
  objective: "Echo a one-line greeting and stop.",
  context: "",
  constraints: ["Stop after one assistant message."],
  definitionOfDone: ["A greeting was emitted."],
  riskLevel: "low",
  budget: {
    maxSpendUsd: 0.1,
    maxSandboxSeconds: 30,
    maxToolCalls: 0,
    maxWallClockSeconds: 60,
  },
  approvalPolicy: { kind: "auto" },
};

const okJson = (body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) =>
  new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });

describe("createApiClient.signIn", () => {
  it("posts to /api/auth/sign-in/email and stores the session cookie", async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("http://localhost:3001/api/auth/sign-in/email");
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe(JSON.stringify({ email: "demo@orcs.to", password: "pw" }));
      return new Response("{}", {
        status: 200,
        headers: { "set-cookie": "better-auth.session=xyz; Path=/; HttpOnly" },
      });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    const result = await client.signIn({ email: "demo@orcs.to", password: "pw" });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.cookie).toBe("better-auth.session=xyz");
    }
  });

  it("returns missing-cookie when the response has no Set-Cookie", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;
    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    const result = await client.signIn({ email: "demo@orcs.to", password: "pw" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("missing-cookie");
    }
  });

  it("returns http-error on a non-2xx", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("bad pw", { status: 401 }),
    ) as unknown as typeof fetch;
    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    const result = await client.signIn({ email: "demo@orcs.to", password: "pw" });
    expect(result.ok).toBe(false);
    if (!result.ok && result.error.kind === "http-error") {
      expect(result.error.status).toBe(401);
      expect(result.error.body).toBe("bad pw");
    }
  });

  it("returns network-error when fetch throws", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    const result = await client.signIn({ email: "demo@orcs.to", password: "pw" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("network-error");
    }
  });
});

describe("createApiClient authed methods", () => {
  it("requires a prior signIn for createMission/startMission/getMission/getReceipt", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });

    const create = await client.createMission(sampleMission);
    expect(create.ok).toBe(false);
    if (!create.ok) expect(create.error.kind).toBe("missing-cookie");

    const start = await client.startMission("msn_abc");
    expect(start.ok).toBe(false);
    const get = await client.getMission("msn_abc");
    expect(get.ok).toBe(false);
    const receipt = await client.getReceipt("msn_abc");
    expect(receipt.ok).toBe(false);

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("createMission posts the body with the captured cookie", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return new Response("{}", {
          status: 200,
          headers: { "set-cookie": "better-auth.session=cookie-1; Path=/" },
        });
      }
      return okJson({ id: "msn_abc", status: "draft", title: "Hello, orcs" });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
    const result = await client.createMission(sampleMission);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe("msn_abc");
    }
    expect(calls[1]?.url).toBe("http://localhost:3001/missions");
    expect(calls[1]?.init?.method).toBe("POST");
    const headers = new Headers(calls[1]?.init?.headers ?? {});
    expect(headers.get("cookie")).toBe("better-auth.session=cookie-1");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("startMission posts to /missions/:id/start", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      call += 1;
      if (call === 1) {
        return new Response("{}", {
          status: 200,
          headers: { "set-cookie": "s=1" },
        });
      }
      expect(String(url)).toBe("http://localhost:3001/missions/msn_abc/start");
      expect(init?.method).toBe("POST");
      return okJson({ missionRunId: "run_1", status: "running" });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
    const result = await client.startMission("msn_abc");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.missionRunId).toBe("run_1");
      expect(result.value.status).toBe("running");
    }
  });

  it("getMission GETs /missions/:id and parses status", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      call += 1;
      if (call === 1) {
        return new Response("{}", { status: 200, headers: { "set-cookie": "s=1" } });
      }
      expect(String(url)).toBe("http://localhost:3001/missions/msn_abc");
      expect(init?.method).toBe("GET");
      return okJson({ id: "msn_abc", status: "succeeded", title: "Hello" });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
    const result = await client.getMission("msn_abc");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe("succeeded");
    }
  });

  it("getReceipt GETs /missions/:id/receipt", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      call += 1;
      if (call === 1) {
        return new Response("{}", { status: 200, headers: { "set-cookie": "s=1" } });
      }
      expect(String(url)).toBe("http://localhost:3001/missions/msn_abc/receipt");
      return okJson({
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
      });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
    const result = await client.getReceipt("msn_abc");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.finalAnswer).toBe("hello!");
      expect(result.value.costs.totalUsd).toBeCloseTo(0.0001);
    }
  });

  it("returns http-error on a non-2xx authed response", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call += 1;
      if (call === 1) {
        return new Response("{}", { status: 200, headers: { "set-cookie": "s=1" } });
      }
      return new Response('{"error":"not-found"}', { status: 404 });
    }) as unknown as typeof fetch;

    const client = createApiClient({ baseUrl: "http://localhost:3001", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
    const result = await client.getReceipt("msn_missing");

    expect(result.ok).toBe(false);
    if (!result.ok && result.error.kind === "http-error") {
      expect(result.error.status).toBe(404);
    }
  });

  it("strips trailing slashes from baseUrl", async () => {
    const fetchImpl = vi.fn(async (url) => {
      expect(String(url)).toBe("http://localhost:3001/api/auth/sign-in/email");
      return new Response("{}", { status: 200, headers: { "set-cookie": "s=1" } });
    }) as unknown as typeof fetch;
    const client = createApiClient({ baseUrl: "http://localhost:3001///", fetchImpl });
    await client.signIn({ email: "demo@orcs.to", password: "pw" });
  });
});
