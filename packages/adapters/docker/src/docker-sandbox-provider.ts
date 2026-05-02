import { randomBytes } from "node:crypto";
import { PassThrough, type Readable } from "node:stream";
import Docker from "dockerode";
import type { Container, ContainerCreateOptions } from "dockerode";
import { extract as tarExtract, pack as tarPack } from "tar-stream";

import type {
  CreateSandboxFailure,
  CreateSandboxInput,
  DownloadFailure,
  ExecFailure,
  ExecResult,
  NetworkPolicy,
  Sandbox,
  SandboxId,
  SandboxProvider,
  SandboxSnapshot,
  SnapshotFailure,
} from "@orcs-to/core";
import { err, sandboxId as makeSandboxId, ok } from "@orcs-to/core";
import type { Result } from "@orcs-to/core";

/**
 * Construction options for {@link DockerSandboxProvider}. The default
 * dockerode constructor reads `DOCKER_HOST` / the local socket; pass
 * `docker` to point at a custom daemon.
 */
export type DockerSandboxProviderOptions = {
  readonly docker?: Docker;
  /**
   * Override the in-process TTL watchdog. Useful for testing TTL
   * behaviour without waiting wall-clock seconds.
   */
  readonly setTimer?: (callback: () => void, ms: number) => NodeJS.Timeout;
  readonly clearTimer?: (handle: NodeJS.Timeout) => void;
};

type Entry = {
  readonly sandbox: Sandbox;
  readonly container: Container;
  watchdog: NodeJS.Timeout | null;
};

const SANDBOX_LABEL = "io.orcs-to.sandbox";

const networkModeFor = (policy: NetworkPolicy): string | undefined => {
  switch (policy.kind) {
    case "isolated":
      return "none";
    case "open":
      return undefined;
    case "allowlist":
      // TODO(docker-sandbox): real egress allowlist requires a reverse-proxy
      // egress filter — recorded but not enforced in v0. The sandbox row
      // stores the declared intent; the receipt should record the deviation.
      return undefined;
  }
};

const envRecordToList = (env: Readonly<Record<string, string>>): string[] =>
  Object.entries(env).map(([k, v]) => `${k}=${v}`);

/**
 * Wait for a stream to fully drain into a buffer. Used to collect
 * stdout/stderr chunks during `exec`.
 */
const drainBuffer = async (source: NodeJS.ReadableStream): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of source) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
};

/**
 * Build a single-entry tar archive containing `filePath` with `content`.
 * The Docker Engine archive endpoint speaks tar.
 */
const packSingleFileAsync = async (filePath: string, content: Uint8Array): Promise<Buffer> => {
  const archive = tarPack();
  // strip the leading slash; tar entries are relative.
  const entryName = filePath.replace(/^\/+/, "");
  archive.entry({ name: entryName, mode: 0o644, size: content.byteLength }, Buffer.from(content));
  archive.finalize();
  return drainBuffer(archive);
};

/**
 * Extract the first file entry from a tar stream. Used by `download`
 * since the archive endpoint always returns tar even for single files.
 */
const unpackSingleFile = (source: NodeJS.ReadableStream): Promise<Uint8Array | null> =>
  new Promise((resolve, reject) => {
    const extract = tarExtract();
    let resolved = false;

    extract.on("entry", (header, stream, next) => {
      if (resolved || header.type !== "file") {
        stream.on("end", next);
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => {
        resolved = true;
        resolve(new Uint8Array(Buffer.concat(chunks)));
        next();
      });
      stream.on("error", reject);
    });

    extract.on("finish", () => {
      if (!resolved) resolve(null);
    });
    extract.on("error", reject);

    source.pipe(extract);
  });

/**
 * Pull an image, waiting for the docker pull stream to finish. Returns
 * a Result so caller can map 404 → image-not-found.
 */
const pullImage = async (
  docker: Docker,
  image: string,
  signal?: AbortSignal,
): Promise<Result<void, CreateSandboxFailure>> => {
  let stream: NodeJS.ReadableStream;
  try {
    stream = (await docker.pull(image, {})) as NodeJS.ReadableStream;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (/not found|no such image|manifest unknown/i.test(message)) {
      return err({ kind: "image-not-found", image });
    }
    return err({ kind: "provider-error", details: message });
  }

  return new Promise<Result<void, CreateSandboxFailure>>((resolve) => {
    const onAbort = () => {
      // best-effort cancel of the pull stream
      (stream as Readable).destroy(new Error("aborted"));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        resolve(err({ kind: "provider-error", details: "aborted" }));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    // dockerode exposes followProgress on the modem at runtime even though
    // it's not in @types/dockerode.
    const modem = (docker as unknown as { modem: { followProgress: FollowProgressFn } }).modem;
    modem.followProgress(stream, (followErr: Error | null) => {
      if (signal) signal.removeEventListener("abort", onAbort);
      if (followErr) {
        if (/not found|no such image|manifest unknown/i.test(followErr.message)) {
          resolve(err({ kind: "image-not-found", image }));
          return;
        }
        resolve(err({ kind: "provider-error", details: followErr.message }));
        return;
      }
      resolve(ok(undefined));
    });
  });
};

// Type alias for the docker-modem followProgress helper signature.
type FollowProgressCallback = (err: Error | null, output?: unknown) => void;
type FollowProgressFn = (
  stream: NodeJS.ReadableStream,
  onFinished: FollowProgressCallback,
  onProgress?: (event: unknown) => void,
) => void;

const generateSandboxId = (): SandboxId =>
  makeSandboxId(`docker-sbx-${randomBytes(8).toString("hex")}`);

/**
 * Real Docker-backed `SandboxProvider`. Uses dockerode against the local
 * Docker Engine API. Honors `NetworkPolicy` (`isolated` → `none`,
 * `open` → bridge), enforces TTL via an in-process watchdog with
 * `HostConfig.AutoRemove` as a backstop, and ships byte streams over
 * the archive endpoint (no shelling out).
 *
 * `snapshot` is intentionally `snapshot-unsupported` — Docker commit
 * is heavy and out of v0 scope.
 */
export class DockerSandboxProvider implements SandboxProvider {
  private readonly docker: Docker;
  private readonly setTimer: (callback: () => void, ms: number) => NodeJS.Timeout;
  private readonly clearTimer: (handle: NodeJS.Timeout) => void;
  private readonly entries = new Map<SandboxId, Entry>();

  constructor(options: DockerSandboxProviderOptions = {}) {
    this.docker = options.docker ?? new Docker();
    this.setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));
  }

  async create(
    input: CreateSandboxInput,
    signal?: AbortSignal,
  ): Promise<Result<Sandbox, CreateSandboxFailure>> {
    if (signal?.aborted) {
      return err({ kind: "provider-error", details: "aborted" });
    }

    const pullResult = await pullImage(this.docker, input.image, signal);
    if (!pullResult.ok) return pullResult;

    const id = generateSandboxId();
    const networkMode = networkModeFor(input.networkPolicy);

    const createOpts: ContainerCreateOptions = {
      Image: input.image,
      Env: envRecordToList(input.env),
      Labels: {
        [SANDBOX_LABEL]: id,
        "io.orcs-to.org-id": input.orgId,
        "io.orcs-to.network-policy": input.networkPolicy.kind,
      },
      // Keep the container alive so exec calls land somewhere. `tail -f /dev/null`
      // is the classic idle entrypoint that works on alpine and most distros.
      Cmd: ["sh", "-c", "tail -f /dev/null"],
      HostConfig: {
        AutoRemove: true,
        ...(networkMode ? { NetworkMode: networkMode } : {}),
      },
      Tty: false,
    };

    let container: Container;
    try {
      container = await this.docker.createContainer(createOpts);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/no such image|not found/i.test(message)) {
        return err({ kind: "image-not-found", image: input.image });
      }
      return err({ kind: "provider-error", details: message });
    }

    try {
      await container.start();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // best-effort cleanup
      try {
        await container.remove({ force: true });
      } catch {
        // ignored
      }
      return err({ kind: "provider-error", details: message });
    }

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

    const entry: Entry = { sandbox, container, watchdog: null };
    this.entries.set(id, entry);

    if (input.ttlSeconds > 0) {
      entry.watchdog = this.setTimer(() => {
        // Best-effort destroy on TTL expiry.
        void this.destroy({ sandboxId: id });
      }, input.ttlSeconds * 1000);
    }

    return ok(sandbox);
  }

  async exec(input: {
    readonly sandboxId: SandboxId;
    readonly command: string;
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string>>;
    readonly signal?: AbortSignal;
  }): Promise<Result<ExecResult, ExecFailure>> {
    const entry = this.entries.get(input.sandboxId);
    if (!entry) return err("sandbox-not-found");

    const startedAt = Date.now();

    let exec: Awaited<ReturnType<Container["exec"]>>;
    try {
      const execOpts: Parameters<Container["exec"]>[0] = {
        Cmd: ["sh", "-c", input.command],
        AttachStdout: true,
        AttachStderr: true,
        ...(input.cwd ? { WorkingDir: input.cwd } : {}),
        ...(input.env ? { Env: envRecordToList(input.env) } : {}),
      };
      exec = await entry.container.exec(execOpts);
    } catch {
      return err("sandbox-not-ready");
    }

    let stream: NodeJS.ReadWriteStream;
    try {
      stream = (await exec.start({})) as unknown as NodeJS.ReadWriteStream;
    } catch {
      return err("sandbox-not-ready");
    }

    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const modem = (this.docker as unknown as { modem: { demuxStream: DemuxStreamFn } }).modem;
    modem.demuxStream(stream, stdout, stderr);

    const onAbort = () => {
      (stream as unknown as Readable).destroy(new Error("aborted"));
    };
    if (input.signal) {
      if (input.signal.aborted) {
        onAbort();
      } else {
        input.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    // The source stream ends when the exec process exits. demuxStream pipes
    // bytes into the PassThroughs but does not propagate end — so we end
    // them manually when the source signals end/close/error, otherwise
    // drainBuffer below would hang forever.
    const onSourceDone = () => {
      stdout.end();
      stderr.end();
    };
    stream.on("end", onSourceDone);
    stream.on("close", onSourceDone);
    stream.on("error", onSourceDone);

    const [stdoutBuf, stderrBuf] = await Promise.all([drainBuffer(stdout), drainBuffer(stderr)]);

    if (input.signal) input.signal.removeEventListener("abort", onAbort);

    let exitCode = 0;
    try {
      const info = await exec.inspect();
      exitCode = info.ExitCode ?? 0;
    } catch {
      // If inspect fails (e.g., aborted), report a non-zero code.
      exitCode = -1;
    }

    return ok({
      exitCode,
      stdout: stdoutBuf.toString("utf8"),
      stderr: stderrBuf.toString("utf8"),
      durationMs: Date.now() - startedAt,
    });
  }

  async upload(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly content: Uint8Array;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">> {
    const entry = this.entries.get(input.sandboxId);
    if (!entry) return err("sandbox-not-found");

    // Split path into directory + filename. The Docker archive endpoint
    // wants the destination directory in `path` and the tar entry's
    // filename inside the archive.
    const lastSlash = input.path.lastIndexOf("/");
    const targetDir = lastSlash <= 0 ? "/" : input.path.slice(0, lastSlash);
    const filename = lastSlash < 0 ? input.path : input.path.slice(lastSlash + 1);

    const archive = await packSingleFileAsync(filename, input.content);
    await entry.container.putArchive(archive, { path: targetDir });
    return ok(undefined);
  }

  async download(input: {
    readonly sandboxId: SandboxId;
    readonly path: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<Uint8Array, DownloadFailure>> {
    const entry = this.entries.get(input.sandboxId);
    if (!entry) return err("sandbox-not-found");

    let stream: NodeJS.ReadableStream;
    try {
      stream = await entry.container.getArchive({ path: input.path });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/not found|no such file/i.test(message) || /404/.test(message)) {
        return err("path-not-found");
      }
      return err("path-not-found");
    }

    const content = await unpackSingleFile(stream);
    if (content === null) return err("path-not-found");
    return ok(content);
  }

  async snapshot(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<SandboxSnapshot, SnapshotFailure>> {
    if (!this.entries.has(input.sandboxId)) return err("sandbox-not-found");
    return err("snapshot-unsupported");
  }

  async destroy(input: {
    readonly sandboxId: SandboxId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, "sandbox-not-found">> {
    const entry = this.entries.get(input.sandboxId);
    if (!entry) return err("sandbox-not-found");

    if (entry.watchdog) {
      this.clearTimer(entry.watchdog);
      entry.watchdog = null;
    }

    try {
      await entry.container.stop({ t: 1 });
    } catch {
      // already stopped is fine
    }
    try {
      await entry.container.remove({ force: true });
    } catch {
      // already removed (e.g., AutoRemove fired) is fine
    }

    this.entries.delete(input.sandboxId);
    return ok(undefined);
  }
}

// Helper type aliases describing dockerode's modem methods that are
// available at runtime but not in @types/dockerode.
type DemuxStreamFn = (
  stream: NodeJS.ReadWriteStream,
  stdout: NodeJS.WritableStream,
  stderr: NodeJS.WritableStream,
) => void;
