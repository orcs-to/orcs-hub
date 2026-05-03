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
import {
  approvalId,
  artifactId,
  checkpointId,
  clanId,
  missionId,
  missionRunId,
  orcId,
  orgId,
  receiptId,
  sandboxId,
  skillId,
  toolId,
  userId,
} from "./ids";
import { getSessionToken } from "./session";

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
 * The contract the UI consumes. Both `MockApiClient` and `FetchApiClient`
 * produce identical types — every type comes from `@orcs-to/core`, so
 * swapping clients is a one-line change.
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
 * Wire shapes returned by `apps/api`. Keep these tight to what the
 * client actually consumes. Source of truth: `apps/api/src/schemas.ts`
 * and `apps/api/src/loaders.ts`. We deliberately re-declare the subset
 * here instead of importing from `@orcs-to/api` to keep the browser
 * bundle free of Hono/Drizzle.
 */
type WireMission = {
  readonly id: string;
  readonly orgId: string;
  readonly title: string;
  readonly objective: string;
  readonly context: string;
  readonly constraints: readonly string[];
  readonly definitionOfDone: readonly string[];
  readonly owner: string;
  readonly assignee: Mission["assignee"];
  readonly riskLevel: Mission["riskLevel"];
  readonly budget: Mission["budget"];
  readonly deadline: string | null;
  readonly approvalPolicy: Mission["approvalPolicy"];
  readonly status: Mission["status"];
  readonly createdAt: string;
  readonly updatedAt: string;
};

type WireMissionRun = {
  readonly id: string;
  readonly missionId: string;
  readonly attempt: number;
  readonly status: MissionRun["status"];
  readonly sandboxId: string | null;
  readonly checkpointId: string | null;
  readonly receiptId: string | null;
  readonly error: { code: string; message: string; stack?: string } | null;
  readonly cancelReason: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
};

type WireCheckpoint = {
  readonly id: string;
  readonly missionRunId: string;
  readonly reason: Checkpoint["reason"];
  readonly summary: string;
  readonly evidence: readonly Checkpoint["evidence"][number][];
  readonly requiredReviewer: string;
  readonly outcome: Checkpoint["outcome"];
  readonly resolvedAt: string | null;
  readonly createdAt: string;
};

type WireReceipt = {
  readonly id: string;
  readonly orgId: string;
  readonly missionId: string;
  readonly missionRunId: string;
  readonly plan: readonly string[];
  readonly actions: readonly {
    readonly kind: Receipt["actions"][number]["kind"];
    readonly summary: string;
    readonly at: string;
    readonly ref?: string;
  }[];
  readonly artifactIds: readonly string[];
  readonly approvalIds: readonly string[];
  readonly costs: Receipt["costs"];
  readonly risks: readonly string[];
  readonly finalAnswer: string;
  readonly authoredBy: string;
  readonly createdAt: string;
};

type WireApproval = {
  readonly id: string;
  readonly checkpointId: string;
  readonly approverId: string;
  readonly outcome: Approval["outcome"];
  readonly note: string | null;
  readonly createdAt: string;
};

type WireClan = {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly purpose: string;
  readonly members: readonly string[];
  readonly chainOfCommand: Clan["chainOfCommand"];
  readonly escalationPolicy: Clan["escalationPolicy"];
  readonly createdAt: string;
  readonly updatedAt: string;
};

type WireOrc = {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly role: string;
  readonly runtime: Orc["runtime"];
  readonly clanId: string | null;
  readonly capabilities: readonly string[];
  readonly toolIds: readonly string[];
  readonly skillIds: readonly string[];
  readonly permissions: readonly string[];
  readonly memoryScope: Orc["memoryScope"];
  readonly costModel: Orc["costModel"];
  readonly createdAt: string;
  readonly updatedAt: string;
};

type WireRunEvent = {
  readonly kind: "started" | "checkpoint" | "completed" | "failed" | "cancelled";
  readonly missionRunId: string;
  readonly at: string;
  readonly checkpointId?: string;
  readonly receiptId?: string;
  readonly reason?: string;
  readonly error?: { code: string; message: string; stack?: string };
};

const wireToMission = (w: WireMission): Mission => ({
  id: missionId(w.id),
  orgId: orgId(w.orgId),
  title: w.title,
  objective: w.objective,
  context: w.context,
  constraints: w.constraints,
  definitionOfDone: w.definitionOfDone,
  owner: userId(w.owner),
  assignee: w.assignee,
  riskLevel: w.riskLevel,
  budget: w.budget,
  deadline: w.deadline ? new Date(w.deadline) : null,
  approvalPolicy: w.approvalPolicy,
  status: w.status,
  createdAt: new Date(w.createdAt),
  updatedAt: new Date(w.updatedAt),
});

const wireToMissionRun = (w: WireMissionRun): MissionRun => {
  const base = {
    id: missionRunId(w.id),
    missionId: missionId(w.missionId),
    attempt: w.attempt,
    startedAt: new Date(w.startedAt),
  };
  switch (w.status) {
    case "queued":
      return { ...base, status: "queued" };
    case "running":
      return { ...base, status: "running", sandboxId: sandboxId(w.sandboxId ?? "") };
    case "checkpointed":
      return {
        ...base,
        status: "checkpointed",
        sandboxId: sandboxId(w.sandboxId ?? ""),
        checkpointId: checkpointId(w.checkpointId ?? ""),
      };
    case "succeeded":
      return {
        ...base,
        status: "succeeded",
        receiptId: receiptId(w.receiptId ?? ""),
        endedAt: new Date(w.endedAt ?? w.startedAt),
      };
    case "failed":
      return {
        ...base,
        status: "failed",
        error: w.error ?? { code: "unknown", message: "unknown" },
        endedAt: new Date(w.endedAt ?? w.startedAt),
      };
    case "cancelled":
      return {
        ...base,
        status: "cancelled",
        reason: w.cancelReason ?? "cancelled",
        endedAt: new Date(w.endedAt ?? w.startedAt),
      };
  }
};

const wireToCheckpoint = (w: WireCheckpoint): Checkpoint => ({
  id: checkpointId(w.id),
  missionRunId: missionRunId(w.missionRunId),
  reason: w.reason,
  summary: w.summary,
  evidence: w.evidence,
  requiredReviewer:
    w.requiredReviewer === "any-org-member" ? "any-org-member" : userId(w.requiredReviewer),
  outcome: w.outcome,
  createdAt: new Date(w.createdAt),
  resolvedAt: w.resolvedAt ? new Date(w.resolvedAt) : null,
});

const wireToApproval = (w: WireApproval): Approval => ({
  id: approvalId(w.id),
  checkpointId: checkpointId(w.checkpointId),
  approverId: userId(w.approverId),
  outcome: w.outcome,
  note: w.note,
  createdAt: new Date(w.createdAt),
});

const wireToClan = (w: WireClan): Clan => ({
  id: clanId(w.id),
  orgId: orgId(w.orgId),
  name: w.name,
  purpose: w.purpose,
  members: w.members.map((m) => orcId(m)),
  chainOfCommand: w.chainOfCommand,
  escalationPolicy: w.escalationPolicy,
  createdAt: new Date(w.createdAt),
  updatedAt: new Date(w.updatedAt),
});

const wireToOrc = (w: WireOrc): Orc => ({
  id: orcId(w.id),
  orgId: orgId(w.orgId),
  name: w.name,
  role: w.role,
  runtime: w.runtime,
  clanId: w.clanId === null ? null : clanId(w.clanId),
  capabilities: w.capabilities,
  toolIds: w.toolIds.map((id) => toolId(id)),
  skillIds: w.skillIds.map((id) => skillId(id)),
  permissions: w.permissions,
  memoryScope: w.memoryScope,
  costModel: w.costModel,
  createdAt: new Date(w.createdAt),
  updatedAt: new Date(w.updatedAt),
});

const wireToRunEvent = (w: WireRunEvent): RunEngineEvent => {
  const at = new Date(w.at);
  const runId = missionRunId(w.missionRunId);
  switch (w.kind) {
    case "started":
      return { kind: "started", missionRunId: runId, at };
    case "checkpoint":
      return {
        kind: "checkpoint",
        missionRunId: runId,
        checkpointId: checkpointId(w.checkpointId ?? ""),
        at,
      };
    case "completed":
      return {
        kind: "completed",
        missionRunId: runId,
        receiptId: receiptId(w.receiptId ?? ""),
        at,
      };
    case "failed":
      return {
        kind: "failed",
        missionRunId: runId,
        error: w.error ?? { code: "unknown", message: "unknown" },
        at,
      };
    case "cancelled":
      return {
        kind: "cancelled",
        missionRunId: runId,
        reason: w.reason ?? "cancelled",
        at,
      };
  }
};

const wireToReceipt = (w: WireReceipt): Receipt => ({
  id: receiptId(w.id),
  orgId: orgId(w.orgId),
  missionId: missionId(w.missionId),
  missionRunId: missionRunId(w.missionRunId),
  plan: w.plan,
  actions: w.actions.map((a) =>
    a.ref !== undefined
      ? { kind: a.kind, summary: a.summary, at: new Date(a.at), ref: a.ref }
      : { kind: a.kind, summary: a.summary, at: new Date(a.at) },
  ),
  artifactIds: w.artifactIds.map((id) => artifactId(id)),
  approvalIds: w.approvalIds.map((id) => approvalId(id)),
  costs: w.costs,
  risks: w.risks,
  finalAnswer: w.finalAnswer,
  authoredBy: w.authoredBy === "system" ? "system" : userId(w.authoredBy),
  createdAt: new Date(w.createdAt),
});

const DEFAULT_BUDGET: Mission["budget"] = {
  maxSpendUsd: 5,
  maxSandboxSeconds: 1800,
  maxToolCalls: 50,
  maxWallClockSeconds: 1800,
} as const;

/**
 * Real HTTP client. Talks to `apps/api` over fetch. Sends
 * `Authorization: Bearer <token>` from `getSessionToken()`. Wire
 * conversions (ISO date strings → `Date`, plain strings → branded IDs)
 * live in this file so view code keeps consuming domain types.
 *
 * v0 caveats:
 *   - No retry / backoff. Network errors propagate to the caller.
 *   - `listRunEvents` returns the historical lifecycle log for the
 *     latest run (sourced from `audit_events` server-side). Live
 *     streaming is a future track.
 *   - `createMission` synthesizes the required-by-API fields
 *     (`riskLevel`, `budget`, `definitionOfDone`, `approvalPolicy`)
 *     from sane defaults so the Command view's single textarea ships
 *     a draft mission.
 */
export class FetchApiClient implements ApiClient {
  private readonly baseUrl: string;
  private readonly tokenSource: () => string | null;

  constructor(
    baseUrl: string,
    options?: {
      readonly getToken?: () => string | null;
    },
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.tokenSource = options?.getToken ?? getSessionToken;
  }

  async me(): Promise<FixtureMe> {
    const wire = await this.request<{
      readonly userId: string;
      readonly orgId: string;
      readonly expiresAt: string;
    }>("GET", "/me");
    return {
      userId: wire.userId,
      email: "",
      orgId: wire.orgId,
      orgName: "",
    };
  }

  async listMissions(): Promise<readonly Mission[]> {
    const wire = await this.request<{
      readonly items: readonly WireMission[];
      readonly total: number;
      readonly limit: number;
      readonly offset: number;
    }>("GET", "/missions");
    return wire.items.map(wireToMission);
  }

  async getMission(id: string): Promise<Mission | null> {
    const wire = await this.request<WireMission | null>(
      "GET",
      `/missions/${encodeURIComponent(id)}`,
      { allow404: true },
    );
    return wire ? wireToMission(wire) : null;
  }

  async createMission(input: CreateMissionInput): Promise<Mission> {
    const body = {
      title: input.title,
      objective: input.objective,
      context: input.context ?? "",
      constraints: [],
      definitionOfDone: [input.objective.slice(0, 200)],
      riskLevel: "low" as const,
      budget: DEFAULT_BUDGET,
      approvalPolicy: { kind: "auto" as const },
    };
    const wire = await this.request<WireMission>("POST", "/missions", { body });
    return wireToMission(wire);
  }

  async listMissionRuns(id: string): Promise<readonly MissionRun[]> {
    const wire = await this.request<{ readonly items: readonly WireMissionRun[] }>(
      "GET",
      `/missions/${encodeURIComponent(id)}/runs`,
    );
    return wire.items.map(wireToMissionRun);
  }

  async listCheckpoints(id: string): Promise<readonly Checkpoint[]> {
    const wire = await this.request<{ readonly items: readonly WireCheckpoint[] }>(
      "GET",
      `/missions/${encodeURIComponent(id)}/checkpoints`,
    );
    return wire.items.map(wireToCheckpoint);
  }

  async listApprovals(id: string): Promise<readonly Approval[]> {
    const wire = await this.request<{ readonly items: readonly WireApproval[] }>(
      "GET",
      `/missions/${encodeURIComponent(id)}/approvals`,
    );
    return wire.items.map(wireToApproval);
  }

  // Historical event log: backed by `audit_events` filtered to the
  // mission's latest run. Live streaming (SSE/websocket) is a future
  // track. The mission detail view picks the latest run id from
  // `listMissionRuns` and queries this route.
  async listRunEvents(missionId: string): Promise<readonly RunEngineEvent[]> {
    const runs = await this.listMissionRuns(missionId);
    const latest = runs[0];
    if (!latest) return [];
    const wire = await this.request<{ readonly items: readonly WireRunEvent[] }>(
      "GET",
      `/missions/${encodeURIComponent(missionId)}/runs/${encodeURIComponent(latest.id)}/events`,
    );
    return wire.items.map(wireToRunEvent);
  }

  async getReceipt(id: string): Promise<Receipt | null> {
    const wire = await this.request<WireReceipt | null>(
      "GET",
      `/missions/${encodeURIComponent(id)}/receipt`,
      { allow404: true },
    );
    return wire ? wireToReceipt(wire) : null;
  }

  async approveCheckpoint(cpId: string, note?: string): Promise<void> {
    await this.request<unknown>(
      "POST",
      `/checkpoints/${encodeURIComponent(cpId)}/approve`,
      note !== undefined ? { body: { note } } : { body: {} },
    );
  }

  async rejectCheckpoint(cpId: string, note?: string): Promise<void> {
    await this.request<unknown>(
      "POST",
      `/checkpoints/${encodeURIComponent(cpId)}/reject`,
      note !== undefined ? { body: { note } } : { body: {} },
    );
  }

  async listClans(): Promise<readonly Clan[]> {
    const wire = await this.request<{ readonly items: readonly WireClan[] }>("GET", "/clans");
    return wire.items.map(wireToClan);
  }

  async listOrcs(): Promise<readonly Orc[]> {
    const wire = await this.request<{ readonly items: readonly WireOrc[] }>("GET", "/orcs");
    return wire.items.map(wireToOrc);
  }

  async listReceipts(): Promise<readonly Receipt[]> {
    const wire = await this.request<{
      readonly items: readonly WireReceipt[];
      readonly total: number;
      readonly limit: number;
      readonly offset: number;
    }>("GET", "/receipts");
    return wire.items.map(wireToReceipt);
  }

  private async request<T>(
    method: string,
    path: string,
    options?: {
      readonly body?: unknown;
      readonly allow404?: boolean;
    },
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {};
    const token = this.tokenSource();
    if (token !== null && token.length > 0) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const init: RequestInit = {
      method,
      headers,
      credentials: "include",
    };
    if (options?.body !== undefined) {
      init.body = JSON.stringify(options.body);
    }
    const res = await fetch(url, init);
    if (res.status === 404 && options?.allow404 === true) {
      return null as T;
    }
    if (!res.ok) {
      const snippet = await res
        .text()
        .then((t) => t.slice(0, 200))
        .catch(() => "");
      throw new Error(
        `FetchApiClient: ${method} ${path} failed: ${res.status} ${res.statusText} ${snippet}`.trim(),
      );
    }
    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }
}

let cachedClient: ApiClient | undefined;

/**
 * Returns the singleton client for the current process. Production
 * default is the live `FetchApiClient`; the mock is opt-in for the demo
 * tour (run the web app without the api up).
 *
 *   NEXT_PUBLIC_USE_MOCK_API=1  → `MockApiClient` (deterministic
 *                                  fixtures, no network calls).
 *   anything else (incl. unset) → `FetchApiClient` against
 *                                  `NEXT_PUBLIC_API_URL`, defaulting to
 *                                  `http://localhost:3001`.
 *
 * The vitest setup pins `NEXT_PUBLIC_USE_MOCK_API=1` so the existing
 * view tests render against fixtures; the `FetchApiClient` MSW suite
 * constructs the client directly and never touches this factory.
 */
export function apiClient(): ApiClient {
  if (cachedClient) return cachedClient;
  const useMock = process.env["NEXT_PUBLIC_USE_MOCK_API"] === "1";
  if (useMock) {
    cachedClient = new MockApiClient();
  } else {
    const apiUrl = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";
    cachedClient = new FetchApiClient(apiUrl);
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
