import type { ClanId, OrcId, OrgId, SkillId, ToolId } from "../types/branded.js";

/**
 * What kind of worker an orc actually is. Each runtime is implemented by
 * an `AgentAdapter`. The `human` runtime represents a person assigned
 * directly via the same Mission interface as machine workers.
 */
export type OrcRuntime =
  | "claude-code"
  | "claude-agent-sdk"
  | "openai-codex"
  | "openai-agents-sdk"
  | "openhands"
  | "langgraph"
  | "crewai"
  | "mastra"
  | "mcp-server"
  | "shell-script"
  | "human";

/**
 * Cost expectations used for budget admission control. Estimates only —
 * actual cost is recorded per mission run and aggregated into receipts.
 */
export type OrcCostModel = {
  readonly estimatedCostPerMissionUsd: number;
  readonly billingUnit: "per-token" | "per-second" | "per-call" | "fixed";
};

/**
 * A delegatable worker. Capabilities are advertised free-form labels that
 * policy and routing can match against (e.g. "typescript", "writes-prs",
 * "reads-prod-db"). Permissions and memoryScope constrain what the orc
 * may touch and remember across missions.
 */
export type Orc = {
  readonly id: OrcId;
  readonly orgId: OrgId;
  readonly name: string;
  readonly role: string;
  readonly runtime: OrcRuntime;
  readonly clanId: ClanId | null;
  readonly capabilities: readonly string[];
  readonly toolIds: readonly ToolId[];
  readonly skillIds: readonly SkillId[];
  readonly permissions: readonly string[];
  readonly memoryScope: "ephemeral" | "mission" | "clan" | "org";
  readonly costModel: OrcCostModel;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
