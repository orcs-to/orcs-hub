import type {
  CreateSandboxFailure,
  CreateSandboxInput,
  DownloadFailure,
  ExecFailure,
  ExecResult,
  Sandbox,
  SandboxId,
  SandboxProvider,
  SandboxSnapshot,
  SnapshotFailure,
} from "@orcs-to/core";
import { err, sandboxId as makeSandboxId, ok } from "@orcs-to/core";
import type { Result } from "@orcs-to/core";

/**
 * In-memory variant of {@link DockerSandboxProvider} for downstream
 * tests that don't have a Docker daemon. Mirrors the docker provider's
 * external shape (sandbox id prefix, registry semantics, snapshot-unsupported)
 * so callers can swap without test churn.
 */
export class MemoryDockerSandboxProvider implements SandboxProvider {
  private readonly sandboxes = new Map<SandboxId, Sandbox>();
  private readonly files = new Map<string, Uint8Array>();
  private counter = 0;

  async create(
    input: CreateSandboxInput,
    _signal?: AbortSignal,
  ): Promise<Result<Sandbox, CreateSandboxFailure>> {
    this.counter += 1;
    const id = makeSandboxId(`docker-mem-sbx-${this.counter}`);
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
    this.files.set(`${input.sandboxId}:${input.path}`, input.content);
    return ok(undefined);
  }

  async download(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<Uint8Array, DownloadFailure>> {
    if (!this.sandboxes.has(input.sandboxId)) return err("sandbox-not-found");
    const content = this.files.get(`${input.sandboxId}:${input.path}`);
    if (content === undefined) return err("path-not-found");
    return ok(content);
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
    for (const key of Array.from(this.files.keys())) {
      if (key.startsWith(`${input.sandboxId}:`)) this.files.delete(key);
    }
    return ok(undefined);
  }
}
