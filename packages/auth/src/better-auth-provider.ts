import {
  type AuthProvider,
  type Membership,
  type OrgId,
  type ResolveSessionFailure,
  type Result,
  type Role,
  type Session,
  type SessionToken,
  type UserId,
  err,
  ok,
  orgId as toOrgId,
  userId as toUserId,
} from "@orcs-to/core";
import type { OrcsDb } from "@orcs-to/db";
import { memberships } from "@orcs-to/db/schema";
import { and, eq } from "drizzle-orm";
import { resolveActiveOrgId } from "./active-org.js";
import type { BetterAuth } from "./better-auth.js";
import { headersFromToken } from "./token.js";

/**
 * Dependencies for `BetterAuthProvider`. Constructed externally so tests
 * can stub the Better Auth handle and the DB.
 */
export type BetterAuthProviderDeps = {
  readonly auth: BetterAuth;
  readonly db: OrcsDb;
};

const READ_ACTIONS = new Set(["read", "list", "view", "get"]);
const WRITE_ACTIONS = new Set([
  "read",
  "list",
  "view",
  "get",
  "write",
  "create",
  "update",
  "delete",
]);

/**
 * `AuthProvider` backed by Better Auth.
 *
 * Tenancy posture: Better Auth's tables (`users`, `sessions`,
 * `accounts`, `verifications`) are not under FORCE RLS. They are global
 * identity tables; tenant scoping kicks in only after the session is
 * resolved and the API enters `withTenant`. The membership lookup in
 * `listMemberships` reads the `memberships` table directly without
 * `withTenant` because the user must see all of their memberships
 * across orgs to choose an active org.
 *
 * `hasPermission` v0 policy (coarse, role-based):
 *   - `owner`, `admin` — allowed for any action/resource within the org.
 *   - `member` — allowed for `read`, `write`, `create`, `update`,
 *     `delete`, `list`, `view`, `get`.
 *   - `viewer` — allowed for `read`, `list`, `view`, `get` only.
 *   - No matching membership in the requested org — denied.
 *
 * TODO(better-auth_20260502): replace this coarse policy with the real
 * RBAC engine once `packages/policy` lands. The interface stays stable;
 * only the body changes.
 */
export class BetterAuthProvider implements AuthProvider {
  readonly #auth: BetterAuth;
  readonly #db: OrcsDb;

  constructor(deps: BetterAuthProviderDeps) {
    this.#auth = deps.auth;
    this.#db = deps.db;
  }

  async resolveSession(input: {
    readonly token: SessionToken;
    readonly signal?: AbortSignal;
  }): Promise<Result<Session, ResolveSessionFailure>> {
    if (input.signal?.aborted) {
      return err("invalid");
    }
    const headers = headersFromToken(input.token);
    let result: {
      session: { userId: string; expiresAt: Date | string; activeOrgId?: string | null };
    } | null;
    try {
      // `auth.api.getSession` returns `null` for any unparseable /
      // missing / expired token. Genuine errors (DB outage, signature
      // mismatch on a present token) throw; we map throws to
      // `"invalid"` per the contract.
      result = (await this.#auth.api.getSession({ headers })) as {
        session: { userId: string; expiresAt: Date | string; activeOrgId?: string | null };
      } | null;
    } catch {
      return err("invalid");
    }
    if (!result?.session) {
      return err("invalid");
    }
    const expiresAt = new Date(result.session.expiresAt);
    if (Number.isNaN(expiresAt.getTime())) {
      return err("invalid");
    }
    if (expiresAt.getTime() <= Date.now()) {
      return err("expired");
    }
    const orgId = await resolveActiveOrgId({
      db: this.#db,
      userId: result.session.userId,
      sessionActiveOrgId: result.session.activeOrgId ?? null,
    });
    if (!orgId) {
      // No memberships → the session is technically valid but the user
      // cannot act. `revoked` is the closest contract failure (the
      // session has no usable scope). API callers translate this to a
      // 403 with a "no memberships" error code.
      return err("revoked");
    }
    return ok({
      userId: toUserId(result.session.userId),
      orgId,
      expiresAt,
    });
  }

  async listMemberships(input: {
    readonly userId: UserId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Membership[]> {
    if (input.signal?.aborted) {
      return [];
    }
    const rows = await this.#db
      .select({
        orgId: memberships.orgId,
        userId: memberships.userId,
        role: memberships.role,
      })
      .from(memberships)
      .where(eq(memberships.userId, input.userId));
    return rows.map(
      (row): Membership => ({
        orgId: toOrgId(row.orgId),
        userId: toUserId(row.userId),
        role: row.role,
      }),
    );
  }

  async hasPermission(input: {
    readonly userId: UserId;
    readonly orgId: OrgId;
    readonly action: string;
    readonly resource: string;
    readonly signal?: AbortSignal;
  }): Promise<boolean> {
    if (input.signal?.aborted) {
      return false;
    }
    const rows = await this.#db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, input.userId), eq(memberships.orgId, input.orgId)))
      .limit(1);
    const first = rows[0];
    if (!first) {
      return false;
    }
    return roleAllows(first.role, input.action);
  }
}

const roleAllows = (role: Role, action: string): boolean => {
  switch (role) {
    case "owner":
    case "admin":
      return true;
    case "member":
      return WRITE_ACTIONS.has(action);
    case "viewer":
      return READ_ACTIONS.has(action);
  }
};
