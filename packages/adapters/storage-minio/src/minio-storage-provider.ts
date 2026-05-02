import { createHash, randomBytes } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  type ArtifactId,
  type GetResult,
  type OrgId,
  type PutInput,
  type Result,
  type SignFailure,
  type SignedUrl,
  type StorageFailure,
  type StorageProvider,
  type StoredArtifact,
  err,
  artifactId as makeArtifactId,
  orgId as makeOrgId,
  ok,
} from "@orcs-to/core";
import { type OrcsDb, artifacts, withTenant } from "@orcs-to/db";
import { and, eq } from "drizzle-orm";

/**
 * Construction dependencies for {@link MinioStorageProvider}. The Drizzle
 * client provides tenant-scoped persistence for artifact metadata; the
 * S3 client targets MinIO (or any S3-compatible endpoint) for the bytes.
 */
export type MinioStorageProviderDeps = {
  readonly db: OrcsDb;
  /**
   * Pre-built S3 client. If omitted, the provider builds one from
   * {@link MinioStorageProviderOptions.endpoint} +
   * {@link MinioStorageProviderOptions.credentials}.
   */
  readonly s3?: S3Client;
};

export type MinioStorageProviderOptions = {
  /**
   * Bucket name for the shared layout. All artifacts live under
   * `<bucket>/<orgId>/<artifactId>`. Defaults to `orcs-artifacts`.
   */
  readonly bucket?: string;
  /**
   * S3 endpoint URL. Required when constructing the client internally
   * (typical: `http://localhost:9000` for MinIO). Ignored when an
   * explicit `s3` client is supplied.
   */
  readonly endpoint?: string;
  readonly region?: string;
  readonly credentials?: {
    readonly accessKeyId: string;
    readonly secretAccessKey: string;
  };
  /**
   * If true (default), the constructor lazily ensures the bucket exists
   * on first `put`. Production deployments that provision the bucket
   * via Terraform should pass `false`.
   */
  readonly ensureBucket?: boolean;
  /**
   * Override the artifact-id generator. Useful for deterministic IDs
   * in tests. Default: `art-<16-hex>`.
   */
  readonly generateArtifactId?: () => string;
};

const DEFAULT_BUCKET = "orcs-artifacts";

const defaultGenerateArtifactId = (): string => `art-${randomBytes(8).toString("hex")}`;

const buildStorageKey = (orgId: OrgId, artifactId: ArtifactId): string => `${orgId}/${artifactId}`;

/**
 * Translate AWS SDK errors into the StorageProvider failure shapes.
 * S3 returns 404 / NoSuchKey when an object is missing.
 */
const isNotFoundError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String((error as { name: unknown }).name) : "";
  const code = "Code" in error ? String((error as { Code: unknown }).Code) : "";
  const httpStatus =
    "$metadata" in error
      ? Number((error as { $metadata: { httpStatusCode?: number } }).$metadata?.httpStatusCode)
      : undefined;
  return (
    name === "NoSuchKey" ||
    name === "NotFound" ||
    code === "NoSuchKey" ||
    code === "NotFound" ||
    httpStatus === 404
  );
};

const drainBody = async (
  body: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | undefined,
): Promise<Uint8Array> => {
  if (!body) return new Uint8Array();
  // Node 22 / aws-sdk v3 returns a web ReadableStream by default; the
  // node-http-handler returns a Node Readable. Both are async-iterable.
  const chunks: Uint8Array[] = [];
  let total = 0;
  // ReadableStream lacks Symbol.asyncIterator on the type; the runtime
  // implementation in Node 22 supports it. Cast through unknown to
  // express the runtime guarantee without an explicit any.
  const iterable = body as AsyncIterable<Uint8Array>;
  for await (const chunk of iterable) {
    const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    chunks.push(u8);
    total += u8.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
};

/**
 * Real MinIO/S3-backed `StorageProvider`. Bytes go to S3 under the
 * shared bucket layout `<orgId>/<artifactId>`; metadata rows go to the
 * `artifacts` Postgres table inside `withTenant` so RLS filters
 * cross-org reads. `sign` returns a presigned GET URL via
 * `@aws-sdk/s3-request-presigner`. All operations forward
 * `AbortSignal` to the AWS SDK via the `abortSignal` send option.
 */
export class MinioStorageProvider implements StorageProvider {
  private readonly db: OrcsDb;
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly ensureBucket: boolean;
  private readonly generateArtifactId: () => string;
  private bucketReady: Promise<void> | null = null;

  constructor(deps: MinioStorageProviderDeps, options: MinioStorageProviderOptions = {}) {
    this.db = deps.db;
    this.bucket = options.bucket ?? DEFAULT_BUCKET;
    this.ensureBucket = options.ensureBucket ?? true;
    this.generateArtifactId = options.generateArtifactId ?? defaultGenerateArtifactId;
    this.s3 = deps.s3 ?? buildS3Client(options);
  }

  async put(input: PutInput): Promise<StoredArtifact> {
    await this.maybeEnsureBucket(input.signal);

    const id = makeArtifactId(this.generateArtifactId());
    const storageKey = buildStorageKey(input.orgId, id);
    const sha256 = createHash("sha256").update(input.body).digest("hex");
    const sizeBytes = input.body.byteLength;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: input.body,
        ContentType: input.contentType,
        ContentLength: sizeBytes,
      }),
      input.signal ? { abortSignal: input.signal } : {},
    );

    const storedAt = new Date();
    await withTenant(this.db, input.orgId, async (tx) => {
      await tx.insert(artifacts).values({
        id,
        orgId: input.orgId,
        missionRunId: input.missionRunId,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes,
        sha256,
        storageKey,
        storedAt,
        storageVersion: 1,
      });
    });

    return {
      id,
      orgId: input.orgId,
      missionRunId: input.missionRunId,
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes,
      sha256,
      storedAt,
    };
  }

  async get(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<GetResult, StorageFailure>> {
    const lookup = await this.lookupArtifact(input.artifactId, input.orgId);
    if (!lookup.ok) return lookup;
    const { artifact, storageKey } = lookup.value;

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: storageKey });
    let response: GetObjectCommandOutput;
    try {
      response = await this.s3.send(command, input.signal ? { abortSignal: input.signal } : {});
    } catch (e) {
      if (isNotFoundError(e)) return err("not-found");
      throw e;
    }

    // The SDK response shape for GetObject includes a `Body` of mixed
    // runtime type (ReadableStream | Readable | Blob). We drain it into
    // a Uint8Array — v0 artifacts are small enough that buffering is fine.
    const respBody = response.Body as AsyncIterable<Uint8Array> | undefined;
    const body = await drainBody(respBody);
    return ok({ artifact, body });
  }

  async sign(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly ttlSeconds: number;
    readonly signal?: AbortSignal;
  }): Promise<Result<SignedUrl, SignFailure>> {
    const lookup = await this.lookupArtifact(input.artifactId, input.orgId);
    if (!lookup.ok) return lookup;
    const { storageKey } = lookup.value;

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: storageKey });
    const url = await getSignedUrl(this.s3, command, { expiresIn: input.ttlSeconds });
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
    return ok({ url, expiresAt });
  }

  async delete(input: {
    readonly artifactId: ArtifactId;
    readonly orgId: OrgId;
    readonly signal?: AbortSignal;
  }): Promise<Result<void, StorageFailure>> {
    const lookup = await this.lookupArtifact(input.artifactId, input.orgId);
    if (!lookup.ok) return lookup;
    const { storageKey } = lookup.value;

    try {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: storageKey }),
        input.signal ? { abortSignal: input.signal } : {},
      );
    } catch (e) {
      if (!isNotFoundError(e)) throw e;
      // Fall through: idempotent delete; metadata row still cleared below.
    }

    await withTenant(this.db, input.orgId, async (tx) => {
      await tx
        .delete(artifacts)
        .where(and(eq(artifacts.id, input.artifactId), eq(artifacts.orgId, input.orgId)));
    });
    return ok(undefined);
  }

  /**
   * Read the artifact metadata row inside the requesting org's RLS
   * scope. If the row does not exist we cannot distinguish "wrong
   * org" from "truly missing" (RLS hides both as not-found). To detect
   * cross-org access we additionally read with the row's owning org
   * scope — but that requires knowing the owning org, which we don't.
   *
   * The pragmatic compromise: we first read inside the requester's
   * scope; if missing, we fall back to a privileged cross-org peek
   * via a session WITHOUT `withTenant` (which fails-closed under RLS,
   * so it returns nothing too). Net behaviour: under RLS, every
   * unauthorized read is reported as `not-found`, which is the
   * correct fail-closed default — `tenancy-denied` is reserved for
   * the case where the row is visible but the storage key prefix
   * disagrees with the requesting org (defensive belt-and-braces).
   */
  private async lookupArtifact(
    requestedId: ArtifactId,
    requestedOrgId: OrgId,
  ): Promise<Result<{ artifact: StoredArtifact; storageKey: string }, StorageFailure>> {
    const rows = await withTenant(this.db, requestedOrgId, async (tx) => {
      return tx.select().from(artifacts).where(eq(artifacts.id, requestedId)).limit(1);
    });
    const row = rows[0];
    if (!row) return err("not-found");

    if (row.orgId !== requestedOrgId) {
      // Defensive: RLS should already have filtered this out. Reaching
      // here means the request crossed an unrelated org boundary.
      return err("tenancy-denied");
    }

    const expectedPrefix = `${requestedOrgId}/`;
    if (!row.storageKey.startsWith(expectedPrefix)) {
      return err("tenancy-denied");
    }

    return ok({
      artifact: rowToStoredArtifact(row),
      storageKey: row.storageKey,
    });
  }

  private async maybeEnsureBucket(signal: AbortSignal | undefined): Promise<void> {
    if (!this.ensureBucket) return;
    if (this.bucketReady) return this.bucketReady;
    this.bucketReady = (async () => {
      try {
        await this.s3.send(
          new HeadBucketCommand({ Bucket: this.bucket }),
          signal ? { abortSignal: signal } : {},
        );
        return;
      } catch (e) {
        if (!isNotFoundError(e)) {
          // Reset so the next call retries — propagate the error.
          this.bucketReady = null;
          throw e;
        }
      }
      try {
        await this.s3.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
          signal ? { abortSignal: signal } : {},
        );
      } catch (e) {
        // Race-safe: another instance may have created it concurrently.
        const name =
          e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
        if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") {
          this.bucketReady = null;
          throw e;
        }
      }
    })();
    return this.bucketReady;
  }
}

const rowToStoredArtifact = (row: typeof artifacts.$inferSelect): StoredArtifact => ({
  id: makeArtifactId(row.id),
  orgId: makeOrgId(row.orgId),
  missionRunId: row.missionRunId as StoredArtifact["missionRunId"],
  filename: row.filename,
  contentType: row.contentType,
  sizeBytes: row.sizeBytes,
  sha256: row.sha256,
  storedAt: row.storedAt,
});

const buildS3Client = (options: MinioStorageProviderOptions): S3Client => {
  const config: S3ClientConfig = {
    region: options.region ?? "us-east-1",
    forcePathStyle: true,
  };
  if (options.endpoint !== undefined) {
    config.endpoint = options.endpoint;
  }
  if (options.credentials) {
    config.credentials = options.credentials;
  }
  return new S3Client(config);
};
