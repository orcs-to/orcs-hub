/**
 * Centralized string registry. v0 is English-only; deferring i18n is
 * mechanical because no string is hard-coded in JSX.
 *
 * Vocabulary discipline: only Mission, Orc, Clan, Skill, Tool, Sandbox,
 * Checkpoint, Receipt. No "agent", "task", "team", "ticket".
 */
export const strings = {
  brand: "orcs",
  tagline: "missions in. receipts out.",
  nav: {
    command: "Command",
    missions: "Missions",
    clans: "Clans",
    receipts: "Receipts",
  },
  command: {
    heading: "What do you want done?",
    placeholder: "Describe the mission. Example: fix the flaky checkout test in apps/web.",
    submit: "Dispatch",
    counters: {
      active: "Active",
      needsApproval: "Needs approval",
    },
  },
  missions: {
    heading: "Missions",
    columns: {
      title: "Title",
      status: "Status",
      risk: "Risk",
      owner: "Owner",
      cost: "Cost",
      updated: "Updated",
    },
    filters: {
      all: "All",
      active: "Active",
      blocked: "Blocked",
      needsApproval: "Needs approval",
      failed: "Failed",
      complete: "Complete",
    },
    empty: "No missions match this filter.",
  },
  missionDetail: {
    objective: "Objective",
    constraints: "Constraints",
    definitionOfDone: "Definition of done",
    assignedOrc: "Assigned Orc",
    timeline: "Live execution timeline",
    approvals: "Approvals",
    receipt: "Receipt",
    noCheckpoints: "No pending checkpoints.",
    noReceipt: "No receipt yet — the mission has not completed.",
    approve: "Approve",
    reject: "Reject",
  },
  clans: {
    heading: "Orgs and Clans",
    members: "Members",
    chainOfCommand: "Chain of command",
    escalation: "Escalation",
  },
  receipts: {
    heading: "Receipts",
    search: "Search receipts...",
    plan: "Plan",
    actions: "Actions",
    artifacts: "Artifacts",
    costs: "Costs",
    approvals: "Approvals",
    finalAnswer: "Final answer",
    empty: "No receipts match this search.",
  },
} as const;
