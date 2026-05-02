import { createHash } from "node:crypto";
import { artifactId } from "../../types/branded.js";
import type { ArtifactId, OrgId } from "../../types/branded.js";
import { err, ok } from "../../types/result.js";
import type { Result } from "../../types/result.js";
import type {
  GetResult,
  PutInput,
  SignFailure,
  SignedUrl,
  StorageFailure,
  StorageProvider,
  StoredArtifact,
} from "../storage-provider.js";

type Entry = {
  readonly artifact: StoredArtifact;
  readonly body: Uint8Array;
};

/**
 * In-memory StorageProvider for contract testing. Keys artifacts by id
 * and enforces tenancy on read/sign/delete (returns `tenancy-denied`
 * if the requesting orgId does not match the stored orgId).
 *
 * Not for production use — bytes live in process memory and are lost on
 * restart. The OSS production path is `MinioStorageProvider` (separate
 * package, later track).
 */
export class MemoryStorageProvider implements StorageProvider {
  private readonly entries = new Map<ArtifactId, Entry>();
  private counter = 0;

  async put(input: PutInput): Promise<StoredArtifact> {
    this.counter += 1;
    const id = artifactId(`mem-art-${this.counter}`);
    const sha256 = createHash("sha256").update(input.body).digest("hex");
    const artifact: StoredArtifact = {
      id,
      orgId: input.orgId,
      missionRunId: input.missionRunId,
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: input.body.byteLength,
      sha256,
      storedAt: new Date(),
    };
    this.entries.set(id, { artifact, body: input.body });
    return artifact;
  }

  async get(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<GetResult, StorageFailure>> {
    const entry = this.entries.get(input.artifactId);
    if (!entry) return err("not-found");
    if (entry.artifact.orgId !== input.orgId) return err("tenancy-denied");
    return ok(entry);
  }

  async sign(_input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly ttlSeconds: number;
    readonly signal?: AbortSignal;
  }): Promise<Result<SignedUrl, SignFailure>> {
    return err("signing-unsupported");
  }

  async delete(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, StorageFailure>> {
    const entry = this.entries.get(input.artifactId);
    if (!entry) return err("not-found");
    if (entry.artifact.orgId !== input.orgId) return err("tenancy-denied");
    this.entries.delete(input.artifactId);
    return ok(undefined);
  }
}
