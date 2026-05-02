import type { ApprovalPolicy, Mission } from "@orcs-to/core";
import { missionId, orgId, userId } from "@orcs-to/core";

export const aMission = (overrides?: { approvalKind?: ApprovalPolicy["kind"] }): Mission => ({
  id: missionId(`msn_test_${Math.random().toString(36).slice(2, 8)}`),
  orgId: orgId("org_test"),
  title: "Test mission",
  objective: "Verify the contract holds.",
  context: "Contract test fixture.",
  constraints: [],
  definitionOfDone: ["Contract test passes."],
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
  approvalPolicy:
    overrides?.approvalKind === "manual"
      ? { kind: "manual", reviewer: "any-org-member" }
      : overrides?.approvalKind === "policy"
        ? { kind: "policy", policyId: "p_test" }
        : { kind: "auto" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
});
