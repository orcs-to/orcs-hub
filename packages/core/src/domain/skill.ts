import type { OrgId, SkillId, ToolId } from "../types/branded.js";

/**
 * A reusable capability bundle attached to one or more orcs. Pattern
 * matches Anthropic's "Agent Skills" — instructions plus the tools and
 * permissions needed to execute, plus tests/examples that double as
 * regression checks.
 */
export type Skill = {
  readonly id: SkillId;
  readonly orgId: OrgId;
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly requiredToolIds: readonly ToolId[];
  readonly requiredPermissions: readonly string[];
  readonly examples: readonly SkillExample[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type SkillExample = {
  readonly title: string;
  readonly input: string;
  readonly expectedOutcome: string;
};
