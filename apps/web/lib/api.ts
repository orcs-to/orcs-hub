import type {
  Approval,
  Checkpoint,
  Clan,
  Mission,
  MissionRun,
  Orc,
  Receipt,
  RunEngineEvent,
} from "@orcs-to/core";
import {
  type FixtureMe,
  fixtureApprovals,
  fixtureCheckpoints,
  fixtureClans,
  fixtureMe,
  fixtureMissionRuns,
  fixtureMissions,
  fixtureOrcs,
  fixtureReceipts,
  fixtureRunEvents,
} from "./fixtures";
import { missionId } from "./ids";

/**
 * Minimal request shape for the Command view. Mirrors the subset of
 * `CreateMissionRequestSchema` from `apps/api`. Server-side validation
 * still owns the canonical shape; this is what the UI needs to ship a
 * mission from a single textarea.
 */
export type CreateMissionInput = {
  readonly title: string;
  readonly objective: string;
  readonly context?: string;
};

/**
 * The contract the UI consumes. Both `MockApiClient` and the future
 * `FetchApiClient` produce identical types — every type comes from
 * `@orcs-to/core`, so swapping clients is a one-line change.
 */
export interface ApiClient {
  me(): Promise<FixtureMe>;
  listMissions(): Promise<readonly Mission[]>;
  getMission(id: string): Promise<Mission | null>;
  createMission(input: CreateMissionInput): Promise<Mission>;
  listMissionRuns(missionId: string): Promise<readonly MissionRun[]>;
  listCheckpoints(missionId: string): Promise<readonly Checkpoint[]>;
  listApprovals(missionId: string): Promise<readonly Approval[]>;
  listRunEvents(missionId: string): Promise<readonly RunEngineEvent[]>;
  getReceipt(missionId: string): Promise<Receipt | null>;
  approveCheckpoint(checkpointId: string, note?: string): Promise<void>;
  rejectCheckpoint(checkpointId: string, note?: string): Promise<void>;
  listClans(): Promise<readonly Clan[]>;
  listOrcs(): Promise<readonly Orc[]>;
  listReceipts(): Promise<readonly Receipt[]>;
}

/**
 * In-memory implementation backed by deterministic fixtures. Mutations
 * are durable for the lifetime of the process — enough for a developer
 * loop, not enough for production.
 */
export class MockApiClient implements ApiClient {
  private readonly missions: Mission[];
  private readonly checkpointStore: Map<string, Checkpoint[]>;

  constructor() {
    this.missions = [...fixtureMissions];
    this.checkpointStore = new Map();
    for (const m of this.missions) {
      const cps = fixtureCheckpoints[m.id] ?? [];
      this.checkpointStore.set(m.id, [...cps]);
    }
  }

  async me(): Promise<FixtureMe> {
    return fixtureMe;
  }

  async listMissions(): Promise<readonly Mission[]> {
    return [...this.missions].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async getMission(id: string): Promise<Mission | null> {
    return this.missions.find((m) => m.id === id) ?? null;
  }

  async createMission(input: CreateMissionInput): Promise<Mission> {
    const now = new Date();
    const id = missionId(`msn_local_${now.getTime().toString(36)}`);
    const seed = fixtureMissions[0];
    if (!seed) {
      throw new Error("MockApiClient: fixtureMissions is empty");
    }
    const m: Mission = {
      id,
      orgId: seed.orgId,
      title: input.title,
      objective: input.objective,
      context: input.context ?? "",
      constraints: [],
      definitionOfDone: [],
      owner: seed.owner,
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
      createdAt: now,
      updatedAt: now,
    };
    this.missions.unshift(m);
    this.checkpointStore.set(id, []);
    return m;
  }

  async listMissionRuns(id: string): Promise<readonly MissionRun[]> {
    return fixtureMissionRuns[id] ?? [];
  }

  async listCheckpoints(id: string): Promise<readonly Checkpoint[]> {
    return this.checkpointStore.get(id) ?? [];
  }

  async listApprovals(id: string): Promise<readonly Approval[]> {
    return fixtureApprovals[id] ?? [];
  }

  async listRunEvents(id: string): Promise<readonly RunEngineEvent[]> {
    return fixtureRunEvents[id] ?? [];
  }

  async getReceipt(id: string): Promise<Receipt | null> {
    return fixtureReceipts[id] ?? null;
  }

  async approveCheckpoint(cpId: string, _note?: string): Promise<void> {
    this.resolveCheckpoint(cpId, "approved");
  }

  async rejectCheckpoint(cpId: string, _note?: string): Promise<void> {
    this.resolveCheckpoint(cpId, "rejected");
  }

  private resolveCheckpoint(cpId: string, outcome: "approved" | "rejected"): void {
    for (const [missionKey, list] of this.checkpointStore.entries()) {
      const idx = list.findIndex((c) => c.id === cpId);
      if (idx === -1) continue;
      const existing = list[idx];
      if (!existing) continue;
      const updated: Checkpoint = {
        ...existing,
        outcome,
        resolvedAt: new Date(),
      };
      list[idx] = updated;
      this.checkpointStore.set(missionKey, list);
      return;
    }
  }

  async listClans(): Promise<readonly Clan[]> {
    return fixtureClans;
  }

  async listOrcs(): Promise<readonly Orc[]> {
    return fixtureOrcs;
  }

  async listReceipts(): Promise<readonly Receipt[]> {
    return Object.values(fixtureReceipts);
  }
}

/**
 * Stub HTTP client. The real surface lives in `apps/api`. Wiring is a
 * future track — methods throw to surface accidental "real API" calls
 * during the v0 mock-only phase.
 */
export class FetchApiClient implements ApiClient {
  constructor(private readonly baseUrl: string) {}

  private notImplemented(method: string): never {
    throw new Error(
      `FetchApiClient.${method} is not implemented yet (baseUrl=${this.baseUrl}). Set NEXT_PUBLIC_USE_MOCK_API=1 or wait for the api-integration track.`,
    );
  }

  me() {
    return this.notImplemented("me");
  }
  listMissions() {
    return this.notImplemented("listMissions");
  }
  getMission(_id: string) {
    return this.notImplemented("getMission");
  }
  createMission(_input: CreateMissionInput) {
    return this.notImplemented("createMission");
  }
  listMissionRuns(_id: string) {
    return this.notImplemented("listMissionRuns");
  }
  listCheckpoints(_id: string) {
    return this.notImplemented("listCheckpoints");
  }
  listApprovals(_id: string) {
    return this.notImplemented("listApprovals");
  }
  listRunEvents(_id: string) {
    return this.notImplemented("listRunEvents");
  }
  getReceipt(_id: string) {
    return this.notImplemented("getReceipt");
  }
  approveCheckpoint(_id: string, _note?: string) {
    return this.notImplemented("approveCheckpoint");
  }
  rejectCheckpoint(_id: string, _note?: string) {
    return this.notImplemented("rejectCheckpoint");
  }
  listClans() {
    return this.notImplemented("listClans");
  }
  listOrcs() {
    return this.notImplemented("listOrcs");
  }
  listReceipts() {
    return this.notImplemented("listReceipts");
  }
}

let cachedClient: ApiClient | undefined;

/**
 * Returns the singleton client for the current process. Honors:
 *   NEXT_PUBLIC_USE_MOCK_API=1  → always mock (default).
 *   NEXT_PUBLIC_USE_MOCK_API=0  → fetch (requires NEXT_PUBLIC_API_URL).
 */
export function apiClient(): ApiClient {
  if (cachedClient) return cachedClient;
  const useMock = process.env["NEXT_PUBLIC_USE_MOCK_API"] !== "0";
  const apiUrl = process.env["NEXT_PUBLIC_API_URL"];
  if (!useMock && apiUrl) {
    cachedClient = new FetchApiClient(apiUrl);
  } else {
    cachedClient = new MockApiClient();
  }
  return cachedClient;
}

/**
 * Test/server reset helper — drop the cached singleton so the next
 * `apiClient()` call rebuilds. Useful in vitest setups that want a
 * fresh mock per test.
 */
export function __resetApiClient(): void {
  cachedClient = undefined;
}
