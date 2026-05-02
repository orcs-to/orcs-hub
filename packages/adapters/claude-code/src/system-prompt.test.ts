import type { Mission } from "@orcs-to/core";
import { missionId, orgId, userId } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "./system-prompt.js";

const baseMission = (overrides?: Partial<Mission>): Mission => ({
  id: missionId("msn_test"),
  orgId: orgId("org_test"),
  title: "test",
  objective: "Refactor the auth module.",
  context: "It currently mixes concerns.",
  constraints: ["No new deps", "Keep API stable"],
  definitionOfDone: ["All tests pass", "PR opened"],
  owner: userId("usr_test"),
  assignee: null,
  riskLevel: "low",
  budget: {
    maxSpendUsd: 1,
    maxSandboxSeconds: 60,
    maxToolCalls: 10,
    maxWallClockSeconds: 300,
  },
  deadline: null,
  approvalPolicy: { kind: "auto" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

describe("buildSystemPrompt", () => {
  it("includes all four sections in stable order", () => {
    const prompt = buildSystemPrompt(baseMission());
    const objIdx = prompt.indexOf("# Objective");
    const ctxIdx = prompt.indexOf("# Context");
    const conIdx = prompt.indexOf("# Constraints");
    const dodIdx = prompt.indexOf("# Definition of Done");
    expect(objIdx).toBeGreaterThanOrEqual(0);
    expect(ctxIdx).toBeGreaterThan(objIdx);
    expect(conIdx).toBeGreaterThan(ctxIdx);
    expect(dodIdx).toBeGreaterThan(conIdx);
  });

  it("renders bullet lists for constraints and DoD", () => {
    const prompt = buildSystemPrompt(baseMission());
    expect(prompt).toContain("- No new deps");
    expect(prompt).toContain("- Keep API stable");
    expect(prompt).toContain("- All tests pass");
    expect(prompt).toContain("- PR opened");
  });

  it("emits placeholder copy when sections are empty", () => {
    const prompt = buildSystemPrompt(
      baseMission({
        objective: "",
        context: "",
        constraints: [],
        definitionOfDone: [],
      }),
    );
    expect(prompt).toContain("(no objective specified)");
    expect(prompt).toContain("(no additional context)");
    // Both empty-list sections share the same placeholder.
    const noneCount = prompt.split("(none)").length - 1;
    expect(noneCount).toBe(2);
  });

  it("is deterministic — same mission produces same prompt", () => {
    const m = baseMission();
    expect(buildSystemPrompt(m)).toBe(buildSystemPrompt(m));
  });
});
