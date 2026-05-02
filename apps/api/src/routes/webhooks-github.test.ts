import { sign } from "@octokit/webhooks-methods";
import { NoopAuthProvider, userId } from "@orcs-to/core";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import type { GithubWebhookConfig, MissionsRepository } from "./webhooks-github.js";

const SECRET = "test-secret";
const buildIssuePayload = (
  overrides: Partial<{
    action: "opened" | "labeled" | "closed";
    labels: ReadonlyArray<{ name: string }>;
    fullName: string;
    issueNumber: number;
  }> = {},
) => ({
  action: overrides.action ?? "labeled",
  issue: {
    number: overrides.issueNumber ?? 42,
    title: "Add /healthz",
    body: "Return 200",
    labels: overrides.labels ?? [{ name: "orcs:dispatch" }],
    user: { login: "octocat" },
  },
  repository: {
    owner: { login: "acme" },
    name: "platform",
    full_name: overrides.fullName ?? "acme/platform",
  },
});

const buildConfig = (overrides: Partial<GithubWebhookConfig> = {}): GithubWebhookConfig => ({
  secret: SECRET,
  repoToOrgId: { "acme/platform": "org_acme" },
  dispatchLabel: "orcs:dispatch",
  systemUserId: userId("usr_github_webhook"),
  missionIdFactory: () => "msn_test_001",
  ...overrides,
});

const makeRepo = (
  outcome: "inserted" | "duplicate" = "inserted",
): MissionsRepository & { readonly insert: ReturnType<typeof vi.fn> } => {
  const insert = vi.fn(async () => ({ outcome }));
  return { insertFromIssue: insert, insert };
};

const buildSigned = async (payload: unknown): Promise<{ body: string; signature: string }> => {
  const body = JSON.stringify(payload);
  const signature = await sign(SECRET, body);
  return { body, signature };
};

describe("POST /webhooks/github", () => {
  it("creates a mission for a labeled issue with the dispatch label", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body, signature } = await buildSigned(buildIssuePayload());

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": signature,
        "content-type": "application/json",
      },
      body,
    });

    expect(res.status).toBe(202);
    const payload = (await res.json()) as { outcome: string; missionId: string };
    expect(payload.outcome).toBe("inserted");
    expect(payload.missionId).toBe("msn_test_001");
    expect(repo.insert).toHaveBeenCalledOnce();
    const args = repo.insert.mock.calls[0]?.[0] as
      | undefined
      | {
          orgId: string;
          mission: { id: string; orgId: string; title: string };
          link: { issueNumber: number; owner: string };
        };
    expect(args?.orgId).toBe("org_acme");
    expect(args?.mission.id).toBe("msn_test_001");
    expect(args?.mission.title).toBe("Add /healthz");
    expect(args?.link.issueNumber).toBe(42);
    expect(args?.link.owner).toBe("acme");
  });

  it("returns 204 for an issues.labeled event without the dispatch label", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body, signature } = await buildSigned(
      buildIssuePayload({ labels: [{ name: "good first issue" }] }),
    );

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(204);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("returns 401 on an invalid signature", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body } = await buildSigned(buildIssuePayload());
    const wrongSignature = await sign("not-the-secret", body);

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": wrongSignature,
      },
      body,
    });

    expect(res.status).toBe(401);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("returns 401 when the signature header is missing", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body } = await buildSigned(buildIssuePayload());

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: { "x-github-event": "issues" },
      body,
    });

    expect(res.status).toBe(401);
  });

  it("returns 404 for a repo not in the configured map", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body, signature } = await buildSigned(buildIssuePayload({ fullName: "evil/external" }));

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(404);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("returns 204 for an issues.closed action (out of scope)", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body, signature } = await buildSigned(buildIssuePayload({ action: "closed" }));

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(204);
    expect(repo.insert).not.toHaveBeenCalled();
  });

  it("returns 204 for an unhandled event type (e.g. push)", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const body = JSON.stringify({ ref: "refs/heads/main" });
    const signature = await sign(SECRET, body);

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "push",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(204);
  });

  it("returns 200 with status:ok on a verified ping event", async () => {
    const repo = makeRepo();
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const body = JSON.stringify({ zen: "Speak like a human." });
    const signature = await sign(SECRET, body);

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "ping",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("ok");
  });

  it("returns 200/duplicate when the repository reports an idempotent re-dispatch", async () => {
    const repo = makeRepo("duplicate");
    const app = buildApp({
      authProvider: new NoopAuthProvider(),
      githubWebhook: { config: buildConfig(), repository: repo },
    });
    const { body, signature } = await buildSigned(buildIssuePayload());

    const res = await app.request("/webhooks/github", {
      method: "POST",
      headers: {
        "x-github-event": "issues",
        "x-hub-signature-256": signature,
      },
      body,
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as { outcome: string };
    expect(json.outcome).toBe("duplicate");
  });

  it("404s when the route is not mounted (no githubWebhook config supplied)", async () => {
    const app = buildApp({ authProvider: new NoopAuthProvider() });
    const res = await app.request("/webhooks/github", { method: "POST", body: "{}" });
    expect(res.status).toBe(404);
  });
});
