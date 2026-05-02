// AuthProvider implementations land here. v0 ships only the no-op from
// @orcs-to/core; Better Auth wiring and the WorkOS SSO adapter arrive in
// follow-up tracks.
export { NoopAuthProvider } from "@orcs-to/core";
export type { AuthProvider, Membership, Role, Session, SessionToken } from "@orcs-to/core";
