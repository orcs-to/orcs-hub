import type { Tool } from "../domain/tool.js";
import type { MissionRunId, OrgId, ToolId } from "../types/branded.js";
import type { Result } from "../types/result.js";

export type InvokeInput = {
  readonly toolId: ToolId;
  readonly orgId: OrgId;
  readonly missionRunId: MissionRunId;
  readonly input: unknown;
  readonly signal?: AbortSignal;
};

export type InvokeFailure =
  | { readonly kind: "tool-not-found" }
  | { readonly kind: "permission-denied"; readonly reason: string }
  | { readonly kind: "schema-violation"; readonly details: string }
  | { readonly kind: "tool-error"; readonly details: string };

/**
 * The integration plane: tools an orc can call during a mission. Default
 * implementation is MCP-backed (every MCP tool surfaces as a `Tool` row);
 * adapters for direct HTTP, CLI, and in-process tools also wear this
 * interface.
 *
 * Tenancy is explicit: every operation includes `orgId`. Tools registered
 * by Org A are not visible to Org B even if listed against the same
 * provider instance.
 */
export interface ToolProvider {
  list(input: {
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Tool[]>;

  describe(input: {
    readonly toolId: ToolId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<Tool, "not-found" | "tenancy-denied">>;

  invoke(input: InvokeInput): Promise<Result<unknown, InvokeFailure>>;
}
