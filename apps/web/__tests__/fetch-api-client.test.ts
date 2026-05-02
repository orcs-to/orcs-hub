import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FetchApiClient } from "../lib/api";

/**
 * MSW-backed wire test for the real `FetchApiClient`. We pin URL,
 * method, Authorization header, and parsed-response shape per route.
 * If the API contract drifts, these tests catch it before the UI
 * silently renders the wrong data.
 */

const BASE_URL = "http://api.test.local";
const TOKEN = "test-token-abc";

const handlers: ReturnType<typeof http.get>[] = [];
const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const buildClient = () =>
  new FetchApiClient(BASE_URL, {
    getToken: () => TOKEN,
  });

describe("FetchApiClient", () => {
  it("listMissions: GET /missions, sends Authorization, parses items into Mission[]", async () => {
    const seenAuth: string[] = [];
    server.use(
      http.get(`${BASE_URL}/missions`, ({ request }) => {
        seenAuth.push(request.headers.get("authorization") ?? "");
        return HttpResponse.json({
          items: [
            {
              id: "msn_a",
              orgId: "org_a",
              title: "first",
              objective: "do the thing",
              context: "",
              constraints: [],
              definitionOfDone: ["done"],
              owner: "usr_a",
              assignee: null,
              riskLevel: "low",
              budget: {
                maxSpendUsd: 1,
                maxSandboxSeconds: 60,
                maxToolCalls: 10,
                maxWallClockSeconds: 60,
              },
              deadline: null,
              approvalPolicy: { kind: "auto" },
              status: "draft",
              createdAt: "2026-05-03T08:00:00.000Z",
              updatedAt: "2026-05-03T09:00:00.000Z",
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        });
      }),
    );

    const client = buildClient();
    const missions = await client.listMissions();

    expect(seenAuth).toEqual([`Bearer ${TOKEN}`]);
    expect(missions).toHaveLength(1);
    const first = missions[0];
    expect(first?.id).toBe("msn_a");
    expect(first?.title).toBe("first");
    expect(first?.createdAt).toBeInstanceOf(Date);
    expect(first?.createdAt.toISOString()).toBe("2026-05-03T08:00:00.000Z");
    expect(first?.deadline).toBeNull();
  });

  it("getMission: GET /missions/:id, returns null on 404", async () => {
    server.use(
      http.get(`${BASE_URL}/missions/msn_missing`, () =>
        HttpResponse.json({ error: "not-found", reason: "mission" }, { status: 404 }),
      ),
    );

    const client = buildClient();
    const result = await client.getMission("msn_missing");
    expect(result).toBeNull();
  });

  it("createMission: POST /missions with JSON body, returns parsed Mission", async () => {
    let receivedBody: unknown = null;
    let receivedMethod = "";
    let receivedContentType = "";
    server.use(
      http.post(`${BASE_URL}/missions`, async ({ request }) => {
        receivedMethod = request.method;
        receivedContentType = request.headers.get("content-type") ?? "";
        receivedBody = await request.json();
        return HttpResponse.json(
          {
            id: "msn_created",
            orgId: "org_a",
            title: "fix the test",
            objective: "fix the flaky checkout test",
            context: "",
            constraints: [],
            definitionOfDone: ["fix the flaky checkout test"],
            owner: "usr_a",
            assignee: null,
            riskLevel: "low",
            budget: {
              maxSpendUsd: 5,
              maxSandboxSeconds: 1800,
              maxToolCalls: 50,
              maxWallClockSeconds: 1800,
            },
            deadline: null,
            approvalPolicy: { kind: "auto" },
            status: "draft",
            createdAt: "2026-05-03T10:00:00.000Z",
            updatedAt: "2026-05-03T10:00:00.000Z",
          },
          { status: 201 },
        );
      }),
    );

    const client = buildClient();
    const mission = await client.createMission({
      title: "fix the test",
      objective: "fix the flaky checkout test",
    });

    expect(receivedMethod).toBe("POST");
    expect(receivedContentType).toContain("application/json");
    expect(receivedBody).toMatchObject({
      title: "fix the test",
      objective: "fix the flaky checkout test",
      riskLevel: "low",
    });
    expect(mission.id).toBe("msn_created");
    expect(mission.status).toBe("draft");
  });

  it("approveCheckpoint: POST /checkpoints/:id/approve with optional note", async () => {
    let receivedBody: unknown = null;
    let receivedPath = "";
    server.use(
      http.post(`${BASE_URL}/checkpoints/:id/approve`, async ({ request, params }) => {
        receivedPath = String(params["id"]);
        receivedBody = await request.json();
        return HttpResponse.json({
          id: "apr_x",
          checkpointId: "ckp_x",
          approverId: "usr_a",
          outcome: "approved",
          note: "lgtm",
          createdAt: "2026-05-03T11:00:00.000Z",
        });
      }),
    );

    const client = buildClient();
    await client.approveCheckpoint("ckp_x", "lgtm");
    expect(receivedPath).toBe("ckp_x");
    expect(receivedBody).toEqual({ note: "lgtm" });
  });

  it("getReceipt: GET /missions/:id/receipt, parses ISO dates and lists", async () => {
    server.use(
      http.get(`${BASE_URL}/missions/msn_done/receipt`, () =>
        HttpResponse.json({
          id: "rcp_a",
          orgId: "org_a",
          missionId: "msn_done",
          missionRunId: "run_done",
          plan: ["step 1"],
          actions: [
            {
              kind: "model-call",
              summary: "summarize",
              at: "2026-05-03T11:18:00.000Z",
              ref: "model:1",
            },
          ],
          artifactIds: [],
          approvalIds: ["apr_x"],
          costs: {
            modelTokensInput: 100,
            modelTokensOutput: 50,
            modelCostUsd: 0.01,
            sandboxSeconds: 0,
            sandboxCostUsd: 0,
            toolCalls: 1,
            storageBytes: 0,
            totalUsd: 0.01,
          },
          risks: [],
          finalAnswer: "done",
          authoredBy: "system",
          createdAt: "2026-05-03T11:42:00.000Z",
        }),
      ),
    );

    const client = buildClient();
    const receipt = await client.getReceipt("msn_done");
    expect(receipt).not.toBeNull();
    expect(receipt?.id).toBe("rcp_a");
    expect(receipt?.actions[0]?.at).toBeInstanceOf(Date);
    expect(receipt?.actions[0]?.at.toISOString()).toBe("2026-05-03T11:18:00.000Z");
    expect(receipt?.createdAt).toBeInstanceOf(Date);
    expect(receipt?.authoredBy).toBe("system");
  });

  it("non-2xx surfaces as Error with status in the message", async () => {
    server.use(
      http.get(`${BASE_URL}/missions`, () =>
        HttpResponse.json({ error: "unauthenticated" }, { status: 401 }),
      ),
    );

    const client = buildClient();
    await expect(client.listMissions()).rejects.toThrow(/401/);
  });

  it("omits Authorization header when no token is configured", async () => {
    let seenAuth: string | null = "sentinel";
    server.use(
      http.get(`${BASE_URL}/missions`, ({ request }) => {
        seenAuth = request.headers.get("authorization");
        return HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 });
      }),
    );

    const client = new FetchApiClient(BASE_URL, { getToken: () => null });
    await client.listMissions();
    expect(seenAuth).toBeNull();
  });
});
