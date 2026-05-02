// Public surface for @orcs-to/auth.

export { BetterAuthProvider } from "./better-auth-provider.js";
export type { BetterAuthProviderDeps } from "./better-auth-provider.js";
export { createBetterAuth } from "./better-auth.js";
export type { BetterAuth, CreateBetterAuthInput } from "./better-auth.js";
export { resolveActiveOrgId } from "./active-org.js";
export { SESSION_COOKIE_NAME, headersFromToken, tokenFromHeaders } from "./token.js";

// Re-export the AuthProvider contract surface from core for downstream
// packages that want a single import for both the interface and the
// concrete implementation.
export type {
  AuthProvider,
  Membership,
  ResolveSessionFailure,
  Role,
  Session,
  SessionToken,
} from "@orcs-to/core";
