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
  approvalId,
  checkpointId,
  clanId,
  missionId,
  missionRunId,
  orcId,
  orgId,
  receiptId,
  sandboxId,
  userId,
} from "./ids";

/**
 * Deterministic fixtures for the v0 control plane. All dates are stable
 * (no `new Date()` at module-load) so server-rendered HTML matches the
 * client hydration pass.
 */
const ORG_ID = orgId("org_dev");
const OWNER = userId("usr_ethan");
const REVIEWER = userId("usr_review");

const at = (iso: string): Date => new Date(iso);

export const fixtureOrcs: readonly Orc[] = [
  {
    id: orcId("orc_claude_eng"),
    orgId: ORG_ID,
    name: "claude-eng",
    role: "Senior engineer",
    runtime: "claude-code",
    clanId: clanId("clan_engineering"),
    capabilities: ["typescript", "writes-prs", "reads-repo"],
    toolIds: [],
    skillIds: [],
    permissions: ["repo:read", "repo:write", "github:pr:open"],
    memoryScope: "mission",
    costModel: { estimatedCostPerMissionUsd: 0.85, billingUnit: "per-token" },
    createdAt: at("2026-04-01T10:00:00Z"),
    updatedAt: at("2026-04-30T18:00:00Z"),
  },
  {
    id: orcId("orc_codex_qa"),
    orgId: ORG_ID,
    name: "codex-qa",
    role: "Test fixer",
    runtime: "openai-codex",
    clanId: clanId("clan_engineering"),
    capabilities: ["typescript", "fixes-flaky-tests"],
    toolIds: [],
    skillIds: [],
    permissions: ["repo:read", "repo:write"],
    memoryScope: "mission",
    costModel: { estimatedCostPerMissionUsd: 0.42, billingUnit: "per-token" },
    createdAt: at("2026-04-12T10:00:00Z"),
    updatedAt: at("2026-04-30T18:00:00Z"),
  },
  {
    id: orcId("orc_research"),
    orgId: ORG_ID,
    name: "research-orc",
    role: "Researcher",
    runtime: "openai-agents-sdk",
    clanId: clanId("clan_research"),
    capabilities: ["web-search", "summarization"],
    toolIds: [],
    skillIds: [],
    permissions: ["web:read"],
    memoryScope: "mission",
    costModel: { estimatedCostPerMissionUsd: 0.18, billingUnit: "per-call" },
    createdAt: at("2026-04-20T10:00:00Z"),
    updatedAt: at("2026-04-30T18:00:00Z"),
  },
];

export const fixtureClans: readonly Clan[] = [
  {
    id: clanId("clan_engineering"),
    orgId: ORG_ID,
    name: "Engineering",
    purpose: "Ship code, fix bugs, open PRs.",
    members: [orcId("orc_claude_eng"), orcId("orc_codex_qa")],
    chainOfCommand: { kind: "hierarchical", leader: orcId("orc_claude_eng") },
    escalationPolicy: { kind: "escalate-to-user", userId: OWNER },
    createdAt: at("2026-04-01T10:00:00Z"),
    updatedAt: at("2026-04-30T18:00:00Z"),
  },
  {
    id: clanId("clan_research"),
    orgId: ORG_ID,
    name: "Research",
    purpose: "Source and summarize external context.",
    members: [orcId("orc_research")],
    chainOfCommand: { kind: "mesh" },
    escalationPolicy: { kind: "fail-fast" },
    createdAt: at("2026-04-15T10:00:00Z"),
    updatedAt: at("2026-04-30T18:00:00Z"),
  },
];

const baseBudget = {
  maxSpendUsd: 10,
  maxSandboxSeconds: 1800,
  maxToolCalls: 100,
  maxWallClockSeconds: 3600,
} as const;

export const fixtureMissions: readonly Mission[] = [
  {
    id: missionId("msn_running_001"),
    orgId: ORG_ID,
    title: "Fix the flaky checkout test",
    objective: "Stabilize apps/web/__tests__/checkout.test.ts so it passes 100/100 runs in CI.",
    context:
      "The flake started after the React 19 upgrade. Suspect: a missing `await` on the cart hydration.",
    constraints: ["Do not modify production code under apps/api.", "Stay under $5 of model spend."],
    definitionOfDone: [
      "Test passes 100/100 runs locally with --repeat 100.",
      "PR opened against main with passing CI.",
    ],
    owner: OWNER,
    assignee: { kind: "orc", orcId: orcId("orc_codex_qa") },
    riskLevel: "low",
    budget: baseBudget,
    deadline: at("2026-05-05T17:00:00Z"),
    approvalPolicy: { kind: "auto" },
    status: "running",
    createdAt: at("2026-05-02T08:30:00Z"),
    updatedAt: at("2026-05-03T09:15:00Z"),
  },
  {
    id: missionId("msn_checkpoint_002"),
    orgId: ORG_ID,
    title: "Migrate billing module to v2 schema",
    objective:
      "Generate and apply a Drizzle migration that splits `invoices` into `invoices` + `invoice_lines`.",
    context:
      "Cloud team needs this before Q3. Existing rows must be back-filled without losing the `legacyId` mapping.",
    constraints: [
      "Migration must be reversible.",
      "No downtime.",
      "Touching prod requires a checkpoint.",
    ],
    definitionOfDone: [
      "`pnpm db:generate` produces a clean migration.",
      "Reviewer approves the rollout plan.",
      "Receipt includes the back-fill SQL preview.",
    ],
    owner: OWNER,
    assignee: { kind: "orc", orcId: orcId("orc_claude_eng") },
    riskLevel: "high",
    budget: baseBudget,
    deadline: at("2026-05-10T17:00:00Z"),
    approvalPolicy: { kind: "manual", reviewer: REVIEWER },
    status: "checkpointed",
    createdAt: at("2026-05-01T13:00:00Z"),
    updatedAt: at("2026-05-03T08:42:00Z"),
  },
  {
    id: missionId("msn_succeeded_003"),
    orgId: ORG_ID,
    title: "Summarize the React 19 release notes",
    objective: "Produce a 1-page changelog suitable for the engineering all-hands.",
    context: "Audience: TypeScript engineers familiar with hooks but not concurrency internals.",
    constraints: ["No code blocks > 20 lines."],
    definitionOfDone: ["Markdown artifact attached to receipt."],
    owner: OWNER,
    assignee: { kind: "orc", orcId: orcId("orc_research") },
    riskLevel: "low",
    budget: baseBudget,
    deadline: null,
    approvalPolicy: { kind: "auto" },
    status: "succeeded",
    createdAt: at("2026-04-30T11:00:00Z"),
    updatedAt: at("2026-04-30T11:42:00Z"),
  },
  {
    id: missionId("msn_failed_004"),
    orgId: ORG_ID,
    title: "Auto-triage prod alerts in the last 24h",
    objective: "Group alerts by service, suggest causes, open Linear issues for new fires.",
    context: "Linear integration is intentionally read-only this week.",
    constraints: ["Read-only Linear access."],
    definitionOfDone: ["Issues opened or skip-reason recorded per alert."],
    owner: OWNER,
    assignee: { kind: "clan", clanId: clanId("clan_engineering") },
    riskLevel: "medium",
    budget: baseBudget,
    deadline: at("2026-05-01T08:00:00Z"),
    approvalPolicy: { kind: "auto" },
    status: "failed",
    createdAt: at("2026-04-29T20:00:00Z"),
    updatedAt: at("2026-04-30T02:14:00Z"),
  },
];

export const fixtureMissionRuns: Record<string, readonly MissionRun[]> = {
  msn_running_001: [
    {
      id: missionRunId("run_running_001_a"),
      missionId: missionId("msn_running_001"),
      attempt: 1,
      startedAt: at("2026-05-03T09:15:00Z"),
      status: "running",
      sandboxId: sandboxId("sbx_local_42"),
    },
  ],
  msn_checkpoint_002: [
    {
      id: missionRunId("run_checkpoint_002_a"),
      missionId: missionId("msn_checkpoint_002"),
      attempt: 1,
      startedAt: at("2026-05-03T08:30:00Z"),
      status: "checkpointed",
      sandboxId: sandboxId("sbx_local_43"),
      checkpointId: checkpointId("ckp_billing_apply"),
    },
  ],
  msn_succeeded_003: [
    {
      id: missionRunId("run_succeeded_003_a"),
      missionId: missionId("msn_succeeded_003"),
      attempt: 1,
      startedAt: at("2026-04-30T11:05:00Z"),
      status: "succeeded",
      receiptId: receiptId("rcp_react19"),
      endedAt: at("2026-04-30T11:42:00Z"),
    },
  ],
  msn_failed_004: [
    {
      id: missionRunId("run_failed_004_a"),
      missionId: missionId("msn_failed_004"),
      attempt: 1,
      startedAt: at("2026-04-30T01:45:00Z"),
      status: "failed",
      error: {
        code: "linear-permission-denied",
        message: "Linear integration is read-only; cannot open issues without scope linear:write.",
      },
      endedAt: at("2026-04-30T02:14:00Z"),
    },
  ],
};

export const fixtureCheckpoints: Record<string, readonly Checkpoint[]> = {
  msn_running_001: [],
  msn_checkpoint_002: [
    {
      id: checkpointId("ckp_billing_apply"),
      missionRunId: missionRunId("run_checkpoint_002_a"),
      reason: "risk-policy",
      summary: "About to run a destructive migration on the production replica. Reviewer required.",
      evidence: [
        {
          kind: "diff",
          summary: "Migration 0007_split_invoices.sql (47 lines).",
          ref: "diff:0007_split_invoices",
        },
        {
          kind: "policy-trace",
          summary: "Risk policy `prod-schema-change` required manual review.",
          ref: "policy:prod-schema-change",
        },
      ],
      requiredReviewer: REVIEWER,
      outcome: "pending",
      createdAt: at("2026-05-03T08:42:00Z"),
      resolvedAt: null,
    },
  ],
  msn_succeeded_003: [],
  msn_failed_004: [],
};

export const fixtureApprovals: Record<string, readonly Approval[]> = {
  msn_succeeded_003: [
    {
      id: approvalId("apr_react19_publish"),
      checkpointId: checkpointId("ckp_react19_publish"),
      approverId: REVIEWER,
      outcome: "approved",
      note: "LGTM. Ship it.",
      createdAt: at("2026-04-30T11:38:00Z"),
    },
  ],
};

export const fixtureRunEvents: Record<string, readonly RunEngineEvent[]> = {
  msn_running_001: [
    {
      kind: "started",
      missionRunId: missionRunId("run_running_001_a"),
      at: at("2026-05-03T09:15:00Z"),
    },
  ],
  msn_checkpoint_002: [
    {
      kind: "started",
      missionRunId: missionRunId("run_checkpoint_002_a"),
      at: at("2026-05-03T08:30:00Z"),
    },
    {
      kind: "checkpoint",
      missionRunId: missionRunId("run_checkpoint_002_a"),
      checkpointId: checkpointId("ckp_billing_apply"),
      at: at("2026-05-03T08:42:00Z"),
    },
  ],
  msn_succeeded_003: [
    {
      kind: "started",
      missionRunId: missionRunId("run_succeeded_003_a"),
      at: at("2026-04-30T11:05:00Z"),
    },
    {
      kind: "completed",
      missionRunId: missionRunId("run_succeeded_003_a"),
      receiptId: receiptId("rcp_react19"),
      at: at("2026-04-30T11:42:00Z"),
    },
  ],
  msn_failed_004: [
    {
      kind: "started",
      missionRunId: missionRunId("run_failed_004_a"),
      at: at("2026-04-30T01:45:00Z"),
    },
    {
      kind: "failed",
      missionRunId: missionRunId("run_failed_004_a"),
      error: {
        code: "linear-permission-denied",
        message: "Linear integration is read-only; cannot open issues without scope linear:write.",
      },
      at: at("2026-04-30T02:14:00Z"),
    },
  ],
};

export const fixtureReceipts: Record<string, Receipt> = {
  msn_succeeded_003: {
    id: receiptId("rcp_react19"),
    orgId: ORG_ID,
    missionId: missionId("msn_succeeded_003"),
    missionRunId: missionRunId("run_succeeded_003_a"),
    plan: [
      "Read the React 19 release notes.",
      "Cluster changes by impact: hooks, server components, concurrent.",
      "Draft a 1-page summary.",
      "Self-review against the audience constraint.",
    ],
    actions: [
      {
        kind: "tool-call",
        summary: "fetch(react.dev/blog/react-19)",
        at: at("2026-04-30T11:08:00Z"),
        ref: "tool:fetch:1",
      },
      {
        kind: "model-call",
        summary: "summarize-changes (gpt-4o-mini, 1.2k tokens out)",
        at: at("2026-04-30T11:18:00Z"),
        ref: "model:1",
      },
      {
        kind: "artifact-emit",
        summary: "react-19-summary.md (1.4 KB)",
        at: at("2026-04-30T11:38:00Z"),
        ref: "art:1",
      },
    ],
    artifactIds: [],
    approvalIds: [approvalId("apr_react19_publish")],
    costs: {
      modelTokensInput: 4100,
      modelTokensOutput: 1240,
      modelCostUsd: 0.18,
      sandboxSeconds: 0,
      sandboxCostUsd: 0,
      toolCalls: 3,
      storageBytes: 1432,
      totalUsd: 0.18,
    },
    risks: [],
    finalAnswer:
      "React 19 lands stable use(), Actions, and the new server-component compiler. See the attached one-pager for the engineering all-hands.",
    createdAt: at("2026-04-30T11:42:00Z"),
    authoredBy: "system",
  },
};

export type FixtureMe = {
  readonly userId: string;
  readonly email: string;
  readonly orgId: string;
  readonly orgName: string;
};

export const fixtureMe: FixtureMe = {
  userId: OWNER,
  email: "ethan@orcs.to",
  orgId: ORG_ID,
  orgName: "orcs",
};
