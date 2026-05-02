---
"@orcs-to/adapter-storage-minio": minor
---

Initial public release of `@orcs-to/adapter-storage-minio`.

- `MinioStorageProvider` — real MinIO/S3-backed `StorageProvider`
  implementation built on `@aws-sdk/client-s3` 3.x. Targets MinIO
  locally and AWS S3 (or any S3-compatible endpoint) in cloud
  deployments via the same code path. Uses `forcePathStyle: true`
  so MinIO URL routing works without virtual-hosted DNS.
- Bucket layout: shared bucket + `<orgId>/<artifactId>` key prefix.
  Configurable via the `bucket` option (default `orcs-artifacts`).
  Documented rationale in the track spec — one bucket simplifies
  provisioning, lifecycle policies, and IAM versus one-bucket-
  per-org.
- Tenancy: `get` / `sign` / `delete` look up the artifact metadata
  row inside `withTenant(orgId)` so Postgres RLS filters cross-org
  reads. A defensive storage-key prefix check returns
  `tenancy-denied` when a row is somehow visible but its key
  diverges from the requesting org.
- `put` returns `StoredArtifact` with sha256 + size. Body bytes are
  hashed with `crypto.createHash("sha256")` and shipped to S3 via
  `PutObjectCommand` in a single round-trip.
- `sign` returns a presigned GET URL via
  `@aws-sdk/s3-request-presigner` with caller-supplied TTL.
- All operations honor `AbortSignal` via the AWS SDK's
  `abortSignal` send-options field.
- Persists artifact metadata to the `artifacts` table via
  `@orcs-to/db`'s `withTenant` helper.
- Optional bucket bootstrap (`ensureBucket: true`, default) — calls
  `HeadBucket` then `CreateBucket` on first `put`. Production
  deployments that provision the bucket via Terraform should pass
  `false`.
- Passes `runStorageProviderContract` from `@orcs-to/core` against
  a real MinIO container booted via testcontainers. Integration
  block gated by `ORCS_SKIP_STORAGE_INTEGRATION=1` for hosts
  without Docker.
