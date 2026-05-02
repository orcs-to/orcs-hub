import type { OrgId, UserId } from "../types/branded.js";
import type { Result } from "../types/result.js";

export type SessionToken = string;

export type Session = {
  readonly userId: UserId;
  readonly orgId: OrgId;
  readonly expiresAt: Date;
};

export type Role = "owner" | "admin" | "member" | "viewer";

export type Membership = {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly role: Role;
};

export type ResolveSessionFailure = "invalid" | "expired" | "revoked";

/**
 * Session resolution and authorization. Backed by Better Auth in OSS,
 * Better Auth + WorkOS in cloud (for enterprise SSO). The interface
 * intentionally exposes only the operations the rest of orcs needs;
 * password reset, MFA, account creation, etc. live in the underlying
 * provider's own surface and are not part of this contract.
 */
export interface AuthProvider {
  resolveSession(input: {
    readonly token: SessionToken;
    readonly signal?: AbortSignal;
  }): Promise<Result<Session, ResolveSessionFailure>>;

  listMemberships(input: {
    readonly userId: UserId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Membership[]>;

  hasPermission(input: {
    readonly userId: UserId;
    readonly orgId: OrgId;
    readonly action: string;
    readonly resource: string;
    readonly signal?: AbortSignal;
  }): Promise<boolean>;
}
