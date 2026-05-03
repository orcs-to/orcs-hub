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

  it("listClans: GET /clans, parses items into Clan[] with branded ids", async () => {
    server.use(
      http.get(`${BASE_URL}/clans`, () =>
        HttpResponse.json({
          items: [
            {
              id: "clan_eng",
              orgId: "org_a",
              name: "Engineering",
              purpose: "Ship code",
              members: ["orc_a", "orc_b"],
              chainOfCommand: { kind: "mesh" },
              escalationPolicy: { kind: "fail-fast" },
              createdAt: "2026-05-01T08:00:00.000Z",
              updatedAt: "2026-05-02T08:00:00.000Z",
            },
          ],
        }),
      ),
    );

    const client = buildClient();
    const clans = await client.listClans();
    expect(clans).toHaveLength(1);
    expect(clans[0]?.id).toBe("clan_eng");
    expect(clans[0]?.members).toEqual(["orc_a", "orc_b"]);
    expect(clans[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("listOrcs: GET /orcs, parses items with cost model and runtime", async () => {
    server.use(
      http.get(`${BASE_URL}/orcs`, () =>
        HttpResponse.json({
          items: [
            {
              id: "orc_a",
              orgId: "org_a",
              name: "claude-eng",
              role: "Engineer",
              runtime: "claude-code",
              clanId: "clan_eng",
              capabilities: ["typescript"],
              toolIds: [],
              skillIds: [],
              permissions: ["repo:read"],
              memoryScope: "mission",
              costModel: { estimatedCostPerMissionUsd: 0.5, billingUnit: "per-token" },
              createdAt: "2026-05-01T08:00:00.000Z",
              updatedAt: "2026-05-02T08:00:00.000Z",
            },
          ],
        }),
      ),
    );

    const client = buildClient();
    const orcs = await client.listOrcs();
    expect(orcs).toHaveLength(1);
    expect(orcs[0]?.runtime).toBe("claude-code");
    expect(orcs[0]?.costModel.billingUnit).toBe("per-token");
  });

  it("listReceipts: GET /receipts, parses paginated payload into Receipt[]", async () => {
    server.use(
      http.get(`${BASE_URL}/receipts`, () =>
        HttpResponse.json({
          items: [
            {
              id: "rcp_1",
              orgId: "org_a",
              missionId: "msn_1",
              missionRunId: "run_1",
              plan: ["step"],
              actions: [],
              artifactIds: [],
              approvalIds: [],
              costs: {
                modelTokensInput: 0,
                modelTokensOutput: 0,
                modelCostUsd: 0,
                sandboxSeconds: 0,
                sandboxCostUsd: 0,
                toolCalls: 0,
                storageBytes: 0,
                totalUsd: 0,
              },
              risks: [],
              finalAnswer: "ok",
              authoredBy: "system",
              createdAt: "2026-05-01T08:00:00.000Z",
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        }),
      ),
    );

    const client = buildClient();
    const receipts = await client.listReceipts();
    expect(receipts).toHaveLength(1);
    expect(receipts[0]?.id).toBe("rcp_1");
    expect(receipts[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("listApprovals: GET /missions/:id/approvals, parses items", async () => {
    server.use(
      http.get(`${BASE_URL}/missions/msn_x/approvals`, () =>
        HttpResponse.json({
          items: [
            {
              id: "apv_1",
              checkpointId: "ckp_1",
              approverId: "usr_a",
              outcome: "approved",
              note: null,
              createdAt: "2026-05-01T08:00:00.000Z",
            },
          ],
        }),
      ),
    );

    const client = buildClient();
    const approvals = await client.listApprovals("msn_x");
    expect(approvals).toHaveLength(1);
    expect(approvals[0]?.outcome).toBe("approved");
    expect(approvals[0]?.note).toBeNull();
  });

  it("listRunEvents: chains GET /missions/:id/runs then runs/:runId/events", async () => {
    let eventsPath = "";
    server.use(
      http.get(`${BASE_URL}/missions/msn_x/runs`, () =>
        HttpResponse.json({
          items: [
            {
              id: "run_latest",
              missionId: "msn_x",
              attempt: 1,
              status: "running",
              sandboxId: "sbx_1",
              checkpointId: null,
              receiptId: null,
              error: null,
              cancelReason: null,
              startedAt: "2026-05-01T08:00:00.000Z",
              endedAt: null,
            },
          ],
        }),
      ),
      http.get(`${BASE_URL}/missions/msn_x/runs/:runId/events`, ({ request }) => {
        eventsPath = new URL(request.url).pathname;
        return HttpResponse.json({
          items: [
            {
              kind: "started",
              missionRunId: "run_latest",
              at: "2026-05-01T08:00:00.000Z",
            },
            {
              kind: "checkpoint",
              missionRunId: "run_latest",
              at: "2026-05-01T08:05:00.000Z",
              checkpointId: "ckp_1",
            },
          ],
        });
      }),
    );

    const client = buildClient();
    const events = await client.listRunEvents("msn_x");
    expect(eventsPath).toBe("/missions/msn_x/runs/run_latest/events");
    expect(events).toHaveLength(2);
    expect(events[0]?.kind).toBe("started");
    expect(events[1]?.kind).toBe("checkpoint");
    expect(events[0]?.at).toBeInstanceOf(Date);
  });

  it("listRunEvents: returns [] when there are no runs (does not call /events)", async () => {
    let calledEvents = false;
    server.use(
      http.get(`${BASE_URL}/missions/msn_empty/runs`, () => HttpResponse.json({ items: [] })),
      http.get(`${BASE_URL}/missions/msn_empty/runs/:runId/events`, () => {
        calledEvents = true;
        return HttpResponse.json({ items: [] });
      }),
    );

    const client = buildClient();
    const events = await client.listRunEvents("msn_empty");
    expect(events).toEqual([]);
    expect(calledEvents).toBe(false);
  });
});
