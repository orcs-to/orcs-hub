import type { Sandbox } from "../../domain/sandbox.js";
import { sandboxId as makeSandboxId } from "../../types/branded.js";
import type { SandboxId } from "../../types/branded.js";
import { err, ok } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type {
  CreateSandboxFailure,
  CreateSandboxInput,
  DownloadFailure,
  ExecFailure,
  ExecResult,
  SandboxProvider,
  SandboxSnapshot,
  SnapshotFailure,
} from "../sandbox-provider.js";

/**
 * No-op SandboxProvider for contract testing. Tracks created sandboxes
 * in memory so `exec`/`destroy` can return realistic not-found errors.
 */
export class NoopSandboxProvider implements SandboxProvider {
  private readonly sandboxes = new Map<SandboxId, Sandbox>();
  private counter = 0;

  async create(
    input: CreateSandboxInput,
    _signal?: AbortSignal,
  ): Promise<Result<Sandbox, CreateSandboxFailure>> {
    this.counter += 1;
    const id = makeSandboxId(`noop-sbx-${this.counter}`);
    const sandbox: Sandbox = {
      id,
      orgId: input.orgId,
      missionId: input.missionId,
      runtime: input.runtime,
      image: input.image,
      env: input.env,
      networkPolicy: input.networkPolicy,
      ttlSeconds: input.ttlSeconds,
      state: "ready",
      createdAt: new Date(),
      destroyedAt: null,
    };
    this.sandboxes.set(id, sandbox);
    return ok(sandbox);
  }

  async exec(input: {
    readonly sandboxId: SandboxId;
    readonly command: string;
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string>>;
    readonly signal?: AbortSignal;
  }): Promise<Result<ExecResult, ExecFailure>> {
    if (!this.sandboxes.has(input.sandboxId)) return err("sandbox-not-found");
    return ok({ exitCode: 0, stdout: "", stderr: "", durationMs: 0 });
  }

  async upload(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly content: Uint8Array;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">> {
    if (!this.sandboxes.has(input.sandboxId)) return err("sandbox-not-found");
    return ok(undefined);
  }

  async download(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<Uint8Array, DownloadFailure>> {
    if (!this.sandboxes.has(input.sandboxId)) return err("sandbox-not-found");
    return ok(new Uint8Array());
  }

  async snapshot(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<SandboxSnapshot, SnapshotFailure>> {
    if (!this.sandboxes.has(input.sandboxId)) return err("sandbox-not-found");
    return err("snapshot-unsupported");
  }

  async destroy(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">> {
    if (!this.sandboxes.delete(input.sandboxId)) return err("sandbox-not-found");
    return ok(undefined);
  }
}
