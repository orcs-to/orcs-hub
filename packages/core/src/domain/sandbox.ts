import type { MissionId, OrgId, SandboxId } from "../types/branded.js";

/**
 * Which provider implementation backs this sandbox. The `RuntimeKind` is
 * stored on the row for observability; the actual provider is wired by
 * the run engine via `SandboxProvider`.
 */
export type SandboxRuntimeKind = "docker" | "e2b" | "modal" | "firecracker" | "local-process";

/**
 * Coarse network access policy. Real enforcement lives in the runtime
 * (e.g. Docker network rules, E2B firewall). This field is the declared
 * intent — the receipt should record any deviation.
 */
export type NetworkPolicy =
  | { readonly kind: "isolated" }
  | { readonly kind: "allowlist"; readonly hosts: readonly string[] }
  | { readonly kind: "open" };

/**
 * Sandbox lifecycle state. `creating`/`destroying` are transient; the
 * stable states are `ready` (idle, available), `busy` (executing for a
 * mission), and `destroyed`.
 */
export type SandboxState = "creating" | "ready" | "busy" | "destroying" | "destroyed";

/**
 * The isolated execution environment for a mission run. Sandboxes are
 * scoped to an org and bound to at most one mission at a time. TTL
 * triggers automatic destruction even if the run does not complete.
 */
export type Sandbox = {
  readonly id: SandboxId;
  readonly orgId: OrgId;
  readonly missionId: MissionId | null;
  readonly runtime: SandboxRuntimeKind;
  readonly image: string;
  readonly env: Readonly<Record<string, string>>;
  readonly networkPolicy: NetworkPolicy;
  readonly ttlSeconds: number;
  readonly state: SandboxState;
  readonly createdAt: Date;
  readonly destroyedAt: Date | null;
};
