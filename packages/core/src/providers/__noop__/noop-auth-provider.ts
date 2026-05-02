import type { OrgId, UserId } from "../../types/branded.js";
import { err } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type {
  AuthProvider,
  Membership,
  ResolveSessionFailure,
  Session,
  SessionToken,
} from "../auth-provider.js";

/**
 * No-op AuthProvider that rejects every session token and reports zero
 * memberships. Suitable for contract tests and as a deny-by-default
 * fallback.
 */
export class NoopAuthProvider implements AuthProvider {
  async resolveSession(_input: {
    readonly token: SessionToken;
    readonly signal?: AbortSignal;
  }): Promise<Result<Session, ResolveSessionFailure>> {
    return err("invalid");
  }

  async listMemberships(_input: {
    readonly userId: UserId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Membership[]> {
    return [];
  }

  async hasPermission(_input: {
    readonly userId: UserId;
    readonly orgId: OrgId;
    readonly action: string;
    readonly resource: string;
    readonly signal?: AbortSignal;
  }): Promise<boolean> {
    return false;
  }
}
