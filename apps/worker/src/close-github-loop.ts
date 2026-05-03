import type { GitHubAdapter } from "@orcs-to/adapter-github";
import type { MissionId, MissionRunId, OrgId, ReceiptId } from "@orcs-to/core";
import { isErr } from "@orcs-to/core";
import { type OrcsDb, missionGithubLinks, missions, receipts, withTenant } from "@orcs-to/db";
import { and, eq } from "drizzle-orm";

/**
 * Activity collaborators for `closeGithubLoop`. The `github` adapter is
 * optional so worker boots without GitHub credentials still produce a
 * working activity bag — it just no-ops the close step (returns
 * `skipped: true`) when no adapter is wired.
 */
export type CloseGithubLoopDeps = {
  readonly db: OrcsDb;
  readonly github?: GitHubAdapter;
};

export type CloseGithubLoopInput = {
  readonly missionRunId: MissionRunId;
  readonly missionId: MissionId;
  readonly orgId: OrgId;
  readonly receiptId: ReceiptId;
};

export type CloseGithubLoopOutput =
  | { readonly skipped: true; readonly reason: "no-link" | "no-adapter" }
  | {
      readonly skipped: false;
      readonly prNumber?: number;
      readonly commentId?: number;
      readonly labelChanged: boolean;
    };

const PR_HEAD_PREFIX = "orcs/mission-";
const DEFAULT_BASE_BRANCH = "main";
const DISPATCH_LABEL = "orcs:dispatch";
const DONE_LABEL = "orcs:done";

/**
 * Close the GitHub side of a completed mission. Best-effort by design:
 * any failure is reported through the return value (or via `console.warn`
 * for individual call failures) but never thrown — the workflow caller
 * is expected to swallow exceptions anyway.
 *
 * The PR head branch is the v0 placeholder `orcs/mission-<missionId>`
 * — the sandbox does not yet push to a real remote (follow-up track).
 * The intent is that a downstream track will replace the placeholder
 * head once `SandboxProvider.push(...)` exists.
 */
export const closeGithubLoop = async (
  deps: CloseGithubLoopDeps,
  input: CloseGithubLoopInput,
): Promise<CloseGithubLoopOutput> => {
  if (!deps.github) {
    return { skipped: true, reason: "no-adapter" };
  }

  const loaded = await withTenant(deps.db, input.orgId, async (tx) => {
    const linkRows = await tx
      .select({
        owner: missionGithubLinks.owner,
        repo: missionGithubLinks.repo,
        issueNumber: missionGithubLinks.issueNumber,
      })
      .from(missionGithubLinks)
      .where(
        and(
          eq(missionGithubLinks.orgId, input.orgId),
          eq(missionGithubLinks.missionId, input.missionId),
        ),
      )
      .limit(1);

    const link = linkRows[0];
    if (!link) {
      return null;
    }

    const missionRows = await tx
      .select({ title: missions.title })
      .from(missions)
      .where(and(eq(missions.id, input.missionId), eq(missions.orgId, input.orgId)))
      .limit(1);

    const receiptRows = await tx
      .select({
        plan: receipts.plan,
        finalAnswer: receipts.finalAnswer,
        risks: receipts.risks,
        totalUsd: receipts.totalUsd,
      })
      .from(receipts)
      .where(and(eq(receipts.id, input.receiptId), eq(receipts.orgId, input.orgId)))
      .limit(1);

    return {
      link,
      missionTitle: missionRows[0]?.title ?? `Mission ${input.missionId}`,
      receipt: receiptRows[0] ?? null,
    };
  });

  if (loaded === null) {
    return { skipped: true, reason: "no-link" };
  }

  const { link, missionTitle, receipt } = loaded;
  const plan = receipt?.plan ?? [];
  const risks = receipt?.risks ?? [];
  const finalAnswer = receipt?.finalAnswer ?? "";
  const totalUsd = receipt?.totalUsd ?? 0;

  const ref = {
    owner: link.owner,
    repo: link.repo,
    issueNumber: link.issueNumber,
  };
  const head = `${PR_HEAD_PREFIX}${input.missionId}`;
  const isDraft = risks.length > 0;
  const body = buildPullRequestBody({
    plan,
    finalAnswer,
    totalUsd,
    risks,
    receiptId: input.receiptId,
  });

  let prNumber: number | undefined;
  const prResult = await deps.github.openPullRequest({
    ref,
    title: missionTitle,
    head,
    base: DEFAULT_BASE_BRANCH,
    body: isDraft ? `> Draft — risks present.\n\n${body}` : body,
  });
  if (isErr(prResult)) {
    console.warn("[close-github-loop] openPullRequest failed", {
      missionRunId: input.missionRunId,
      missionId: input.missionId,
      failure: prResult.error,
    });
  } else {
    prNumber = prResult.value.prNumber;
  }

  let commentId: number | undefined;
  const commentBody =
    prNumber !== undefined
      ? `Mission complete — receipt \`${input.receiptId}\`. PR: #${prNumber}.`
      : `Mission complete — receipt \`${input.receiptId}\`. PR open failed; see worker logs.`;
  const commentResult = await deps.github.commentOnIssue({ ref, body: commentBody });
  if (isErr(commentResult)) {
    console.warn("[close-github-loop] commentOnIssue failed", {
      missionRunId: input.missionRunId,
      missionId: input.missionId,
      failure: commentResult.error,
    });
  } else {
    commentId = commentResult.value.commentId;
  }

  let labelChanged = false;
  const labelResult = await deps.github.setIssueLabel({
    ref,
    add: [DONE_LABEL],
    remove: [DISPATCH_LABEL],
  });
  if (isErr(labelResult)) {
    console.warn("[close-github-loop] setIssueLabel failed", {
      missionRunId: input.missionRunId,
      missionId: input.missionId,
      failure: labelResult.error,
    });
  } else {
    labelChanged = true;
  }

  const out: CloseGithubLoopOutput = {
    skipped: false,
    labelChanged,
    ...(prNumber !== undefined ? { prNumber } : {}),
    ...(commentId !== undefined ? { commentId } : {}),
  };
  return out;
};

const buildPullRequestBody = (input: {
  readonly plan: readonly string[];
  readonly finalAnswer: string;
  readonly totalUsd: number;
  readonly risks: readonly string[];
  readonly receiptId: ReceiptId;
}): string => {
  const planList =
    input.plan.length > 0
      ? input.plan.map((step, i) => `${i + 1}. ${step}`).join("\n")
      : "_no plan recorded_";
  const risksList = input.risks.length > 0 ? input.risks.map((r) => `- ${r}`).join("\n") : "_none_";
  const cost = (input.totalUsd / 1_000_000).toFixed(4);
  return [
    "## Mission summary",
    "",
    "### Plan",
    planList,
    "",
    "### Final answer",
    input.finalAnswer || "_no final answer recorded_",
    "",
    "### Risks",
    risksList,
    "",
    "### Cost",
    `Total: $${cost}`,
    "",
    "---",
    `Receipt: \`${input.receiptId}\` — diff captured in the receipt actions.`,
    `Note: head branch \`${PR_HEAD_PREFIX}<missionId>\` is a v0 placeholder; sandbox→remote push is a follow-up track.`,
  ].join("\n");
};
