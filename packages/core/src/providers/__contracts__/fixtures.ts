import type { Mission } from "../../domain/mission.js";
import type { Orc } from "../../domain/orc.js";
import { missionId, missionRunId, orcId, orgId, userId } from "../../types/branded.js";

export const aMission = (overrides?: Partial<Mission>): Mission => ({
  id: missionId("msn_test"),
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
  approvalPolicy: { kind: "auto" },
  status: "ready",
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

export const anOrc = (overrides?: Partial<Orc>): Orc => ({
  id: orcId("orc_test"),
  orgId: orgId("org_test"),
  name: "test-orc",
  role: "tester",
  runtime: "shell-script",
  clanId: null,
  capabilities: [],
  toolIds: [],
  skillIds: [],
  permissions: [],
  memoryScope: "ephemeral",
  costModel: { estimatedCostPerMissionUsd: 0, billingUnit: "fixed" },
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

export const aMissionRunId = (suffix = "1") => missionRunId(`run_test_${suffix}`);
