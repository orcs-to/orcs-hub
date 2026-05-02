import type { NetworkPolicy, Sandbox, SandboxRuntimeKind } from "../domain/sandbox.js";
import type { MissionId, OrgId, SandboxId } from "../types/branded.js";
import type { Result } from "../types/result.js";

export type CreateSandboxInput = {
  readonly orgId: OrgId;
  readonly missionId: MissionId | null;
  readonly runtime: SandboxRuntimeKind;
  readonly image: string;
  readonly env: Readonly<Record<string, string>>;
  readonly networkPolicy: NetworkPolicy;
  readonly ttlSeconds: number;
};

export type CreateSandboxFailure =
  | { readonly kind: "quota-exceeded"; readonly limit: number }
  | { readonly kind: "image-not-found"; readonly image: string }
  | { readonly kind: "provider-error"; readonly details: string };

export type ExecResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
};

export type ExecFailure = "sandbox-not-found" | "sandbox-not-ready";

export type SandboxSnapshot = {
  readonly id: string;
  readonly sandboxId: SandboxId;
  readonly createdAt: Date;
};

export type SnapshotFailure = "sandbox-not-found" | "snapshot-unsupported";
export type DownloadFailure = "sandbox-not-found" | "path-not-found";

/**
 * Isolated execution environments. The OSS implementation backs onto local
 * Docker; the cloud implementation backs onto E2B (Firecracker later).
 * All operations accept `AbortSignal` so a caller-side cancellation does
 * not orphan the sandbox — but note that aborting a `create` may leave
 * a sandbox in a `creating` state that the caller must explicitly destroy.
 */
export interface SandboxProvider {
  create(
    input: CreateSandboxInput,
    signal?: AbortSignal,
  ): Promise<Result<Sandbox, CreateSandboxFailure>>;

  exec(input: {
    readonly sandboxId: SandboxId;
    readonly command: string;
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string>>;
    readonly signal?: AbortSignal;
  }): Promise<Result<ExecResult, ExecFailure>>;

  upload(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly content: Uint8Array;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">>;

  download(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<Uint8Array, DownloadFailure>>;

  snapshot(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<SandboxSnapshot, SnapshotFailure>>;

  destroy(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">>;
}
