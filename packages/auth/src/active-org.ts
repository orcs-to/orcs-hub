import { type OrgId, orgId as toOrgId } from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { memberships } from "@orcs-to/db/schema";
import { eq } from "drizzle-orm";

/**
 * Resolve the active org for a session.
 *
 * Preference order:
 *   1. The `activeOrgId` value stored on the session row (set via
 *      Better Auth's `session.additionalFields` plumbing when the user
 *      switches org).
 *   2. The user's first membership row (deterministic fallback for
 *      single-org users).
 *
 * Returns `null` when the user has no memberships at all. Callers must
 * treat that as "session resolves but no tenant context" — typically a
 * 403 in API code.
 */
export const resolveActiveOrgId = async (input: {
  readonly db: OrcsDb;
  readonly userId: string;
  readonly sessionActiveOrgId?: string | null | undefined;
}): Promise<OrgId | null> => {
  if (input.sessionActiveOrgId) {
    return toOrgId(input.sessionActiveOrgId);
  }
  const rows = await input.db
    .select({ orgId: memberships.orgId })
    .from(memberships)
    .where(eq(memberships.userId, input.userId))
    .limit(1);
  const first = rows[0];
  return first ? toOrgId(first.orgId) : null;
};
