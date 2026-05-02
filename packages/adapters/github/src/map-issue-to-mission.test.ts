import { isErr, isOk, orgId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { mapIssueToMission } from "./map-issue-to-mission.js";
import type { GitHubIssueEvent } from "./types.js";

const buildEvent = (overrides: Partial<GitHubIssueEvent> = {}): GitHubIssueEvent => ({
  action: "labeled",
  issue: {
    number: 42,
    title: "Add a /healthz route",
    body: "we want a healthz endpoint that returns 200 and {status: 'ok'}",
    labels: [{ name: "orcs:dispatch" }, { name: "good first issue" }],
    user: { login: "octocat" },
  },
  repository: {
    owner: { login: "acme" },
    name: "platform",
    full_name: "acme/platform",
  },
  ...overrides,
});

const fixedInput = (event: GitHubIssueEvent) => ({
  event,
  orgId: orgId("org_acme"),
  missionId: "msn_test_001",
  systemUserId: userId("usr_github_webhook"),
});

describe("mapIssueToMission", () => {
  it("produces a deterministic mission row from a labeled issue", () => {
    const result = mapIssueToMission(fixedInput(buildEvent()));
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    const { mission, link } = result.value;

    expect(mission.id).toBe("msn_test_001");
    expect(mission.orgId).toBe("org_acme");
    expect(mission.title).toBe("Add a /healthz route");
    expect(mission.objective).toBe("Add a /healthz route");
    expect(mission.context).toBe("we want a healthz endpoint that returns 200 and {status: 'ok'}");
    expect(mission.definitionOfDone).toEqual(["GitHub issue resolved with a merged PR"]);
    expect(mission.riskLevel).toBe("medium");
    expect(mission.approvalPolicy).toEqual({ kind: "manual", reviewer: "any-org-member" });
    expect(mission.assignee).toBeNull();
    expect(mission.status).toBe("ready");
    expect(mission.ownerId).toBe("usr_github_webhook");
    expect(mission.createdBy).toBe("usr_github_webhook");
    expect(mission.budgetMaxSpendUsd).toBe(5);
    expect(mission.budgetMaxSandboxSeconds).toBe(1800);
    expect(mission.budgetMaxToolCalls).toBe(100);
    expect(mission.budgetMaxWallClockSeconds).toBe(3600);

    expect(link.orgId).toBe("org_acme");
    expect(link.missionId).toBe("msn_test_001");
    expect(link.owner).toBe("acme");
    expect(link.repo).toBe("platform");
    expect(link.issueNumber).toBe(42);
    expect(link.prNumber).toBeNull();
  });

  it("treats a missing issue body as empty context", () => {
    const result = mapIssueToMission(
      fixedInput(
        buildEvent({
          issue: {
            number: 7,
            title: "Bug",
            body: null,
            labels: [{ name: "orcs:dispatch" }],
            user: { login: "ghost" },
          },
        }),
      ),
    );
    expect(isOk(result)).toBe(true);
    if (!isOk(result)) return;
    expect(result.value.mission.context).toBe("");
  });

  it("rejects events without the dispatch label", () => {
    const result = mapIssueToMission(
      fixedInput(
        buildEvent({
          issue: {
            number: 8,
            title: "Boring",
            body: "no",
            labels: [{ name: "good first issue" }],
            user: { login: "ghost" },
          },
        }),
      ),
    );
    expect(isErr(result)).toBe(true);
    if (!isErr(result)) return;
    expect(result.error.kind).toBe("missing-dispatch-label");
  });

  it("respects a custom dispatch label", () => {
    const event = buildEvent({
      issue: {
        number: 9,
        title: "Custom",
        body: "ok",
        labels: [{ name: "ai-do-this" }],
        user: { login: "ghost" },
      },
    });
    const ok = mapIssueToMission({ ...fixedInput(event), dispatchLabel: "ai-do-this" });
    expect(isOk(ok)).toBe(true);

    const bad = mapIssueToMission({ ...fixedInput(event), dispatchLabel: "different" });
    expect(isErr(bad)).toBe(true);
  });

  it("supports the 'opened' action when the dispatch label is already attached", () => {
    const event = buildEvent({ action: "opened" });
    const result = mapIssueToMission(fixedInput(event));
    expect(isOk(result)).toBe(true);
  });
});
