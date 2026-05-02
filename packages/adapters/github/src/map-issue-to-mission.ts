import type { OrgId, Result, UserId } from "@orcs-to/core";
import { err, ok } from "@orcs-to/core";
import type { MissionGithubLinkInsert, MissionInsert } from "@orcs-to/db";
import type { GitHubIssueEvent, MapMissionFailure } from "./types.js";
import { DEFAULT_DISPATCH_LABEL } from "./types.js";

/**
 * Default budget for missions created from GitHub issues. Matches the
 * "engineering team supervising coding agents" v0 sweet spot called out
 * in `conductor/product.md`.
 */
const DEFAULT_BUDGET = {
  maxSpendUsd: 5,
  maxSandboxSeconds: 1800,
  maxToolCalls: 100,
  maxWallClockSeconds: 3600,
} as const;

export type MapIssueToMissionInput = {
  readonly event: GitHubIssueEvent;
  readonly orgId: OrgId;
  readonly missionId: string;
  readonly systemUserId: UserId;
  readonly dispatchLabel?: string;
};

export type MapIssueToMissionOutput = {
  readonly mission: MissionInsert;
  readonly link: MissionGithubLinkInsert;
};

/**
 * Pure deterministic mapping from a GitHub `issues.opened` / `issues.labeled`
 * event into the rows orcs persists. The webhook route is responsible for
 * supplying:
 *
 *   - `orgId` (resolved via the configured `repo→orgId` map)
 *   - `missionId` (typically `msn_<random>`)
 *   - `systemUserId` (the seeded webhook system user; webhooks have no
 *     human author, so a configured system user owns the mission until
 *     someone reassigns).
 *   - `dispatchLabel` (default `orcs:dispatch`)
 *
 * Returns `err({ kind: "missing-dispatch-label" })` when the issue lacks
 * the configured label — e.g. an `issues.labeled` event for a non-dispatch
 * label, which the route should drop with a 204.
 *
 * The output mission is fixed-shape per the spec:
 *   - `objective` = issue title
 *   - `context`   = issue body (or "" when null)
 *   - `definitionOfDone` = ["GitHub issue resolved with a merged PR"]
 *   - `riskLevel` = "medium"
 *   - `approvalPolicy` = manual / any-org-member
 *   - `status` = "ready"
 *   - default budget (above)
 */
export const mapIssueToMission = (
  input: MapIssueToMissionInput,
): Result<MapIssueToMissionOutput, MapMissionFailure> => {
  const dispatchLabel = input.dispatchLabel ?? DEFAULT_DISPATCH_LABEL;

  if (input.event.action !== "opened" && input.event.action !== "labeled") {
    return err({
      kind: "unsupported-event",
      action: input.event.action satisfies never,
    });
  }

  const labelNames = input.event.issue.labels.map((l) => l.name);
  if (!labelNames.includes(dispatchLabel)) {
    return err({ kind: "missing-dispatch-label", label: dispatchLabel });
  }

  const now = new Date();
  const mission: MissionInsert = {
    id: input.missionId,
    orgId: input.orgId,
    title: input.event.issue.title,
    objective: input.event.issue.title,
    context: input.event.issue.body ?? "",
    constraints: [],
    definitionOfDone: ["GitHub issue resolved with a merged PR"],
    ownerId: input.systemUserId,
    assignee: null,
    riskLevel: "medium",
    budgetMaxSpendUsd: DEFAULT_BUDGET.maxSpendUsd,
    budgetMaxSandboxSeconds: DEFAULT_BUDGET.maxSandboxSeconds,
    budgetMaxToolCalls: DEFAULT_BUDGET.maxToolCalls,
    budgetMaxWallClockSeconds: DEFAULT_BUDGET.maxWallClockSeconds,
    deadline: null,
    approvalPolicy: { kind: "manual", reviewer: "any-org-member" },
    status: "ready",
    createdBy: input.systemUserId,
    createdAt: now,
    updatedAt: now,
  };

  const link: MissionGithubLinkInsert = {
    orgId: input.orgId,
    missionId: input.missionId,
    owner: input.event.repository.owner.login,
    repo: input.event.repository.name,
    issueNumber: input.event.issue.number,
    prNumber: null,
    createdAt: now,
    updatedAt: now,
  };

  return ok({ mission, link });
};
