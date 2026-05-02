import type { ToolsRepository, ToolsRow } from "./config.js";

/**
 * In-memory `ToolsRepository` for tests and the contract self-suite.
 * Tenancy is enforced by filtering on `orgId`; cross-org reads return
 * empty results / null.
 */
export class InMemoryToolsRepository implements ToolsRepository {
  private readonly rows = new Map<string, ToolsRow>();

  add(row: ToolsRow): void {
    this.rows.set(row.id, row);
  }

  async listToolsForOrg(input: {
    readonly orgId: string;
    readonly signal?: AbortSignal;
  }): Promise<readonly ToolsRow[]> {
    if (input.signal?.aborted) throw new Error("aborted");
    return [...this.rows.values()].filter((r) => r.orgId === input.orgId);
  }

  async findToolById(input: {
    readonly orgId: string;
    readonly toolId: string;
    readonly signal?: AbortSignal;
  }): Promise<ToolsRow | null> {
    if (input.signal?.aborted) throw new Error("aborted");
    const row = this.rows.get(input.toolId);
    if (!row) return null;
    if (row.orgId !== input.orgId) return null;
    return row;
  }
}
