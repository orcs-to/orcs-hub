import type { GitHubAdapter } from "@orcs-to/adapter-github";
import { missionId, missionRunId, orgId, receiptId } from "@orcs-to/core";
import { ok } from "@orcs-to/core";
import { type Mock, describe, expect, it, vi } from "vitest";
import { closeGithubLoop } from "./close-github-loop.js";

type LinkRow = {
  readonly owner: string;
  readonly repo: string;
  readonly issueNumber: number;
};

type FakeRows = {
  readonly link: LinkRow | null;
  readonly missionTitle: string | null;
  readonly receipt: {
    readonly plan: readonly string[];
    readonly finalAnswer: string;
    readonly risks: readonly string[];
    readonly totalUsd: number;
  } | null;
};

const linkColumns = new Set(["owner", "repo", "issueNumber"]);

const buildFakeDb = (rows: FakeRows) => {
  const setConfigCalls: unknown[] = [];

  // Each query under withTenant runs three selects in order:
  //   1. mission_github_links → link row
  //   2. missions → { title }
  //   3. receipts → { plan, finalAnswer, risks, totalUsd }
  const tx = {
    execute: vi.fn(async (...args: unknown[]) => {
      setConfigCalls.push(args);
    }),
    select: vi.fn((projection: Record<string, unknown>) => {
      const isLinkSelect =
        projection !== undefined && Object.keys(projection).some((k) => linkColumns.has(k));
      const isMissionSelect = projection !== undefined && "title" in projection;
      const isReceiptSelect = projection !== undefined && "plan" in projection;
      return {
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn(async () => {
              if (isLinkSelect) {
                return rows.link ? [rows.link] : [];
              }
              if (isMissionSelect) {
                return rows.missionTitle !== null ? [{ title: rows.missionTitle }] : [];
              }
              if (isReceiptSelect) {
                return rows.receipt ? [rows.receipt] : [];
              }
              return [];
            }),
          })),
        })),
      };
    }),
  };

  const db = {
    transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  };
  return { db, tx, setConfigCalls };
};

const buildGithubStub = (
  overrides: Partial<{
    openPullRequest: GitHubAdapter["openPullRequest"];
    commentOnIssue: GitHubAdapter["commentOnIssue"];
    setIssueLabel: GitHubAdapter["setIssueLabel"];
  }> = {},
) => {
  const calls: string[] = [];
  const openPullRequest =
    overrides.openPullRequest ??
    vi.fn(async (_input) => {
      calls.push("openPullRequest");
      return ok({ prNumber: 42 });
    });
  const commentOnIssue =
    overrides.commentOnIssue ??
    vi.fn(async (_input) => {
      calls.push("commentOnIssue");
      return ok({ commentId: 7 });
    });
  const setIssueLabel =
    overrides.setIssueLabel ??
    vi.fn(async (_input) => {
      calls.push("setIssueLabel");
      return ok(true);
    });

  const adapter = {
    openPullRequest,
    commentOnIssue,
    setIssueLabel,
  } as unknown as GitHubAdapter;

  return {
    adapter,
    calls,
    openPullRequest: openPullRequest as unknown as Mock,
    commentOnIssue: commentOnIssue as unknown as Mock,
    setIssueLabel: setIssueLabel as unknown as Mock,
  };
};

const ids = {
  runId: missionRunId("run_close1"),
  missionId: missionId("msn_close1"),
  orgId: orgId("org_close1"),
  receiptId: receiptId("rct_close1"),
};

const baseInput = {
  missionRunId: ids.runId,
  missionId: ids.missionId,
  orgId: ids.orgId,
  receiptId: ids.receiptId,
} as const;

const linkRow: LinkRow = {
  owner: "acme",
  repo: "platform",
  issueNumber: 99,
};

const happyRows: FakeRows = {
  link: linkRow,
  missionTitle: "Fix login redirect",
  receipt: {
    plan: ["Reproduce bug", "Patch redirect", "Add regression test"],
    finalAnswer: "Patched the redirect handler.",
    risks: [],
    totalUsd: 1_500_000,
  },
};

describe("closeGithubLoop", () => {
  it("returns skipped when no GitHub adapter is wired", async () => {
    const { db } = buildFakeDb(happyRows);
    const result = await closeGithubLoop(
      { db: db as unknown as Parameters<typeof closeGithubLoop>[0]["db"] },
      baseInput,
    );
    expect(result).toEqual({ skipped: true, reason: "no-adapter" });
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("returns skipped when no mission_github_links row exists", async () => {
    const { db } = buildFakeDb({ link: null, missionTitle: null, receipt: null });
    const { adapter, openPullRequest, commentOnIssue, setIssueLabel } = buildGithubStub();

    const result = await closeGithubLoop(
      {
        db: db as unknown as Parameters<typeof closeGithubLoop>[0]["db"],
        github: adapter,
      },
      baseInput,
    );

    expect(result).toEqual({ skipped: true, reason: "no-link" });
    expect(openPullRequest).not.toHaveBeenCalled();
    expect(commentOnIssue).not.toHaveBeenCalled();
    expect(setIssueLabel).not.toHaveBeenCalled();
  });

  it("calls openPullRequest, commentOnIssue, setIssueLabel in order on the happy path", async () => {
    const { db } = buildFakeDb(happyRows);
    const { adapter, calls, openPullRequest, commentOnIssue, setIssueLabel } = buildGithubStub();

    const result = await closeGithubLoop(
      {
        db: db as unknown as Parameters<typeof closeGithubLoop>[0]["db"],
        github: adapter,
      },
      baseInput,
    );

    expect(calls).toEqual(["openPullRequest", "commentOnIssue", "setIssueLabel"]);
    expect(result).toMatchObject({
      skipped: false,
      prNumber: 42,
      commentId: 7,
      labelChanged: true,
    });

    expect(openPullRequest).toHaveBeenCalledTimes(1);
    const prCall = openPullRequest.mock.calls[0]?.[0];
    expect(prCall).toMatchObject({
      ref: { owner: "acme", repo: "platform", issueNumber: 99 },
      title: "Fix login redirect",
      head: `orcs/mission-${ids.missionId}`,
      base: "main",
    });
    // No "Draft" prefix when risks are empty.
    expect(prCall?.body).not.toMatch(/^> Draft/);

    expect(commentOnIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: { owner: "acme", repo: "platform", issueNumber: 99 },
        body: expect.stringContaining("PR: #42"),
      }),
    );

    expect(setIssueLabel).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: { owner: "acme", repo: "platform", issueNumber: 99 },
        add: ["orcs:done"],
        remove: ["orcs:dispatch"],
      }),
    );
  });

  it("opens the PR as a draft when receipt risks are non-empty", async () => {
    const baseReceipt = happyRows.receipt;
    if (baseReceipt === null) throw new Error("test fixture missing receipt");
    const { db } = buildFakeDb({
      ...happyRows,
      receipt: { ...baseReceipt, risks: ["touches auth surface"] },
    });
    const { adapter, openPullRequest } = buildGithubStub();

    await closeGithubLoop(
      {
        db: db as unknown as Parameters<typeof closeGithubLoop>[0]["db"],
        github: adapter,
      },
      baseInput,
    );

    const prCall = openPullRequest.mock.calls[0]?.[0];
    expect(prCall?.body).toMatch(/^> Draft/);
  });

  it("continues to comment + label when openPullRequest fails", async () => {
    const { db } = buildFakeDb(happyRows);
    const failingPr = vi.fn(async () => ({
      ok: false as const,
      error: { kind: "request-failed" as const, status: 500, message: "boom" },
    }));
    const { adapter, commentOnIssue, setIssueLabel } = buildGithubStub({
      openPullRequest: failingPr as unknown as GitHubAdapter["openPullRequest"],
    });

    const result = await closeGithubLoop(
      {
        db: db as unknown as Parameters<typeof closeGithubLoop>[0]["db"],
        github: adapter,
      },
      baseInput,
    );

    expect(commentOnIssue).toHaveBeenCalledTimes(1);
    expect(setIssueLabel).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ skipped: false, labelChanged: true, commentId: 7 });
    expect(result).not.toHaveProperty("prNumber");
    // The fallback comment body indicates failure.
    const commentCall = commentOnIssue.mock.calls[0]?.[0];
    expect(commentCall?.body).toMatch(/PR open failed/);
  });
});
