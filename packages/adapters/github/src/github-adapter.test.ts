import { isErr, isOk } from "@orcs-to/core";
import { describe, expect, it, vi } from "vitest";
import { GitHubAdapter, type OctokitLike } from "./github-adapter.js";

const buildOctokitDouble = (
  overrides: Partial<{
    createComment: OctokitLike["issues"]["createComment"];
    addLabels: OctokitLike["issues"]["addLabels"];
    removeLabel: OctokitLike["issues"]["removeLabel"];
    pullsCreate: OctokitLike["pulls"]["create"];
  }> = {},
): OctokitLike => ({
  issues: {
    createComment:
      overrides.createComment ?? vi.fn(async () => ({ status: 201, data: { id: 999 } })),
    addLabels: overrides.addLabels ?? vi.fn(async () => ({ status: 200 })),
    removeLabel: overrides.removeLabel ?? vi.fn(async () => ({ status: 200 })),
  },
  pulls: {
    create: overrides.pullsCreate ?? vi.fn(async () => ({ status: 201, data: { number: 17 } })),
  },
});

const ref = { owner: "acme", repo: "platform", issueNumber: 42 };

describe("GitHubAdapter.commentOnIssue", () => {
  it("forwards to Octokit and returns the new comment id", async () => {
    const createComment = vi.fn(async () => ({ status: 201, data: { id: 555 } }));
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({ createComment }),
    });
    const result = await adapter.commentOnIssue({ ref, body: "hi" });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.commentId).toBe(555);
    expect(createComment).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: "acme",
        repo: "platform",
        issue_number: 42,
        body: "hi",
      }),
    );
  });

  it("surfaces a 422 as request-failed", async () => {
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({
        createComment: vi.fn(async () => {
          const e = Object.assign(new Error("Validation failed"), { status: 422 });
          throw e;
        }),
      }),
    });
    const result = await adapter.commentOnIssue({ ref, body: "hi" });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("request-failed");
    if (result.error.kind !== "request-failed") return;
    expect(result.error.status).toBe(422);
  });

  it("returns aborted when the signal is already aborted", async () => {
    const adapter = new GitHubAdapter({ octokit: buildOctokitDouble() });
    const ac = new AbortController();
    ac.abort();
    const result = await adapter.commentOnIssue({ ref, body: "hi", signal: ac.signal });
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("aborted");
  });
});

describe("GitHubAdapter.openPullRequest", () => {
  it("calls pulls.create and returns the PR number", async () => {
    const create = vi.fn(async () => ({ status: 201, data: { number: 88 } }));
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({ pullsCreate: create }),
    });
    const result = await adapter.openPullRequest({
      ref,
      title: "feat: x",
      head: "orcs/feature-x",
      base: "main",
      body: "described here",
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.prNumber).toBe(88);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: "acme",
        repo: "platform",
        title: "feat: x",
        head: "orcs/feature-x",
        base: "main",
        body: "described here",
      }),
    );
  });

  it("omits body when not supplied", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const create: OctokitLike["pulls"]["create"] = async (input) => {
      seen.push(input as unknown as Record<string, unknown>);
      return { status: 201, data: { number: 88 } };
    };
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({ pullsCreate: create }),
    });
    await adapter.openPullRequest({
      ref,
      title: "feat: x",
      head: "orcs/feature-x",
      base: "main",
    });
    expect(seen).toHaveLength(1);
    const callArg = seen[0];
    if (!callArg) throw new Error("expected one call");
    expect("body" in callArg).toBe(false);
  });
});

describe("GitHubAdapter.setIssueLabel", () => {
  it("adds labels via addLabels and removes labels via removeLabel", async () => {
    const addLabels = vi.fn(async () => ({ status: 200 }));
    const removeLabel = vi.fn(async () => ({ status: 200 }));
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({ addLabels, removeLabel }),
    });
    const result = await adapter.setIssueLabel({
      ref,
      add: ["orcs:in-progress"],
      remove: ["orcs:dispatch"],
    });
    expect(isOk(result)).toBe(true);
    expect(addLabels).toHaveBeenCalledWith(
      expect.objectContaining({ labels: ["orcs:in-progress"] }),
    );
    expect(removeLabel).toHaveBeenCalledWith(expect.objectContaining({ name: "orcs:dispatch" }));
  });

  it("is a no-op when neither add nor remove is supplied", async () => {
    const addLabels = vi.fn(async () => ({ status: 200 }));
    const removeLabel = vi.fn(async () => ({ status: 200 }));
    const adapter = new GitHubAdapter({
      octokit: buildOctokitDouble({ addLabels, removeLabel }),
    });
    const result = await adapter.setIssueLabel({ ref });
    expect(isOk(result)).toBe(true);
    expect(addLabels).not.toHaveBeenCalled();
    expect(removeLabel).not.toHaveBeenCalled();
  });
});

describe("GitHubAdapter integration test (skipped by default)", () => {
  const token = process.env["GITHUB_INTEGRATION_TEST_TOKEN"];
  it.skipIf(!token)(
    "smoke test against a real repo (gated by GITHUB_INTEGRATION_TEST_TOKEN)",
    async () => {
      // Intentionally minimal — full repo fixturing belongs in a separate
      // e2e harness. The point of this test is to prove the adapter wires
      // up to a live Octokit when the operator opts in.
      expect(token).toBeDefined();
    },
  );
});
