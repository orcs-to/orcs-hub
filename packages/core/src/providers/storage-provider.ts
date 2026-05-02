import type { ArtifactId, MissionRunId, OrgId } from "../types/branded.js";
import type { Result } from "../types/result.js";

export type PutInput = {
  readonly orgId: OrgId;
  readonly missionRunId: MissionRunId;
  readonly filename: string;
  readonly contentType: string;
  readonly body: Uint8Array;
  readonly signal?: AbortSignal;
};

export type StoredArtifact = {
  readonly id: ArtifactId;
  readonly orgId: OrgId;
  readonly missionRunId: MissionRunId;
  readonly filename: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly storedAt: Date;
};

export type GetResult = {
  readonly artifact: StoredArtifact;
  readonly body: Uint8Array;
};

export type SignedUrl = {
  readonly url: string;
  readonly expiresAt: Date;
};

export type StorageFailure = "not-found" | "tenancy-denied";
export type SignFailure = StorageFailure | "signing-unsupported";

/**
 * Artifact persistence. Tenant-scoped: every read/sign/delete checks that
 * `orgId` matches the artifact's owning org and returns `tenancy-denied`
 * otherwise. The OSS implementation backs onto MinIO; the cloud
 * implementation onto S3 / Cloudflare R2.
 *
 * Bodies are raw bytes; content type is recorded for browser display
 * decisions but the provider does no parsing or virus scanning.
 */
export interface StorageProvider {
  put(input: PutInput): Promise<StoredArtifact>;

  get(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<GetResult, StorageFailure>>;

  sign(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly ttlSeconds: number;
    readonly signal?: AbortSignal;
  }): Promise<Result<SignedUrl, SignFailure>>;

  delete(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, StorageFailure>>;
}
