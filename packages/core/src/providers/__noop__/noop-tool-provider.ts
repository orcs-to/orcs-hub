import type { Tool } from "../../domain/tool.js";
import type { OrgId, ToolId } from "../../types/branded.js";
import { err } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type { InvokeFailure, InvokeInput, ToolProvider } from "../tool-provider.js";

/**
 * No-op ToolProvider with no registered tools. All `describe`/`invoke`
 * calls return `tool-not-found`.
 */
export class NoopToolProvider implements ToolProvider {
  async list(_input: {
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Tool[]> {
    return [];
  }

  async describe(_input: {
    readonly toolId: ToolId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<Tool, "not-found" | "tenancy-denied">> {
    return err("not-found");
  }

  async invoke(_input: InvokeInput): Promise<Result<unknown, InvokeFailure>> {
    return err({ kind: "tool-not-found" });
  }
}
