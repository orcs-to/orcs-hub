import { orgId as orgIdBrand } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { tools, withTenant } from "@orcs-to/db";
import { and, eq } from "drizzle-orm";
import type { ToolsRepository, ToolsRow } from "./config.js";

/**
 * Drizzle-backed `ToolsRepository`. Every read goes through `withTenant`,
 * so the Postgres RLS policies key off `orcs.org_id`.
 */
export class DrizzleToolsRepository implements ToolsRepository {
  constructor(private readonly db: OrcsDb) {}

  async listToolsForOrg(input: {
    readonly orgId: string;
    readonly signal?: AbortSignal;
  }): Promise<readonly ToolsRow[]> {
    if (input.signal?.aborted) {
      throw new Error("aborted");
    }
    const rows = await withTenant(this.db, orgIdBrand(input.orgId), async (tx) => {
      return tx.select().from(tools);
    });
    return rows.map(toRow);
  }

  async findToolById(input: {
    readonly orgId: string;
    readonly toolId: string;
    readonly signal?: AbortSignal;
  }): Promise<ToolsRow | null> {
    if (input.signal?.aborted) {
      throw new Error("aborted");
    }
    const rows = await withTenant(this.db, orgIdBrand(input.orgId), async (tx) => {
      return tx
        .select()
        .from(tools)
        .where(and(eq(tools.id, input.toolId), eq(tools.orgId, input.orgId)))
        .limit(1);
    });
    const first = rows[0];
    return first ? toRow(first) : null;
  }
}

const toRow = (row: typeof tools.$inferSelect): ToolsRow => ({
  id: row.id,
  orgId: row.orgId,
  name: row.name,
  description: row.description,
  protocol: row.protocol,
  endpoint: row.endpoint,
  schema: row.schema,
  riskClass: row.riskClass,
  credentialId: row.credentialId ?? null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});
