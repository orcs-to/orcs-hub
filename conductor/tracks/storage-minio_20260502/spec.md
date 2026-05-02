# Specification: MinIO StorageProvider

**Track ID:** storage-minio_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Active

## Summary

Ship a real `StorageProvider` backed by MinIO (and any S3-compatible
endpoint) in a new package `@orcs-to/adapter-storage-minio` at
`packages/adapters/storage-minio/`. The adapter implements the full
`StorageProvider` contract from `@orcs-to/core` —
`put / get / sign / delete` — with `AbortSignal` plumbing, tenant
isolation, sha256 + size on every `put`, presigned URLs on `sign`, and
artifact-metadata persistence to the `artifacts` table via
`@orcs-to/db`'s `withTenant` helper.

## Context

`StorageProvider` is one of the eight sacred provider interfaces. Five
of the eight shipped in waves 1-2 (`RunEngine`, `SandboxProvider`,
`AgentAdapter`, `ToolProvider`, `AuthProvider`); `StorageProvider` is
the next missing piece for the OSS distribution. Receipts and mission
artifacts (logs, diffs, screenshots, generated files) need a durable
home. MinIO is the OSS default — single binary, S3 wire protocol — so
the same adapter targets MinIO locally and AWS S3 (or Cloudflare R2)
in cloud deployments.

The Mission lifecycle so far stores receipts only in Postgres; this
track makes byte payloads first-class.

## User Story

- **As an orcs operator running OSS on my laptop**, I want mission
  artifacts persisted to MinIO so that receipts include downloadable
  evidence (logs, diffs, generated files) that survives a worker
  restart.
- **As an orcs maintainer**, I want one adapter that works against
  both MinIO and AWS S3 (cloud) so that the storage backend is a
  configuration concern, not a code concern.

## Acceptance Criteria

- [x] New package `@orcs-to/adapter-storage-minio` lives at
      `packages/adapters/storage-minio/` with `package.json`,
      `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`,
      `src/index.ts`.
- [x] Exports a `MinioStorageProvider` class implementing
      `StorageProvider`.
- [x] `runStorageProviderContract(() => new MinioStorageProvider(deps))`
      passes end-to-end against a real MinIO container booted via
      testcontainers (gated by `ORCS_SKIP_STORAGE_INTEGRATION=1`).
- [x] **Bucket layout: shared bucket + `<orgId>/<artifactId>` key
      prefix.** Configurable via `bucket` constructor option (default
      `orcs-artifacts`). Documented in the spec rationale below.
- [x] `put` streams the body to S3 PutObject, computes sha256 in
      transit, returns `StoredArtifact` with `sha256` + `sizeBytes`.
- [x] `get` reads the object, verifies the orgId prefix matches the
      requesting orgId, returns `tenancy-denied` if not, `not-found`
      if the row is missing.
- [x] `sign` returns a presigned GET URL via
      `@aws-sdk/s3-request-presigner`. Same tenancy check as `get`.
- [x] `delete` removes the object and the metadata row. Same tenancy
      check.
- [x] All four methods accept `AbortSignal`, forwarded to the AWS SDK
      via the `abortSignal` parameter on each command's
      send-options.
- [x] Persists artifact metadata to the `artifacts` table via
      `@orcs-to/db` `withTenant`. Adapter constructor takes a `db`
      dep (an `OrcsDb`).
- [x] Integration test gated by `ORCS_SKIP_STORAGE_INTEGRATION=1`
      for envs without Docker. Added to `turbo.json` test env
      passthrough.
- [x] `pnpm verify` (typecheck + lint + test) green workspace-wide.
- [x] Wave-1 mission lifecycle smoke test still passes.
- [x] `.changeset/storage-minio.md` minor entry for
      `@orcs-to/adapter-storage-minio`.

## Bucket Layout Rationale

**Shared bucket, key prefix `<orgId>/<artifactId>`.**

Alternatives considered:

1. **One bucket per org.** Cleaner mental model, but requires the
   adapter to call `CreateBucket` on first `put` per org and
   complicates lifecycle policies, IAM, and cross-org analytics.
   On AWS S3, bucket count has account-level limits; on MinIO, every
   bucket is a directory which adds inode overhead.
2. **Shared bucket + `<orgId>/<artifactId>` key prefix.** Picked.
   One bucket to provision; tenancy is enforced by the prefix
   (recorded in the metadata row's `storageKey`) plus a defense-
   in-depth `orgId` check on every `get/sign/delete`. Fits CDN
   prefix policies and S3 Object Lock per-prefix when those land.

The metadata row stores the full `storageKey` (`<orgId>/<artifactId>`),
so a key-layout migration is a metadata-only change later if needed.

## Dependencies

- `repo-skeleton_20260502` — closed. Provides `StorageProvider`
  interface, `runStorageProviderContract`, `MemoryStorageProvider`
  reference.
- `@orcs-to/db` — already shipped. `artifacts` schema and
  `withTenant` helper.
- External: `@aws-sdk/client-s3` 3.x, `@aws-sdk/s3-request-presigner`
  3.x. Dev: `testcontainers` 10.x (using `GenericContainer` with the
  MinIO image to keep version aligned with other adapters).

## Out of Scope

- AWS S3-specific features beyond plain S3 wire protocol
  (Object Lock, intelligent tiering, lifecycle policies). The
  adapter targets the lowest-common S3 surface so MinIO and S3
  share one code path.
- Multipart uploads. v0 artifacts are small (≤ a few MB); add
  multipart when we hit a real artifact >5 MB.
- Server-side encryption knobs (SSE-KMS). MinIO/S3 will default
  to whatever the bucket policy enforces; the adapter does not
  set per-object encryption headers.
- Virus scanning. Receipt-side concern.
- A different adapter for Cloudflare R2 — same code with a
  different endpoint will work; track separately if R2-specific
  features become needed.

## Technical Notes

- **AWS SDK v3.** One client per provider instance. Force
  `forcePathStyle: true` so MinIO routing works (MinIO does not
  support virtual-hosted-style addressing without DNS).
- **sha256 in transit.** `crypto.createHash("sha256")` is fed
  via a streaming wrapper; the body is consumed once into the
  S3 PutObject input and once into the hasher. For Uint8Array
  inputs we hash up-front (cheaper than streaming) and pass the
  bytes to the SDK directly. If a future input variant is a
  Node `Readable`, we tee the stream.
- **Tenancy enforcement.** Two layers: (1) every `get/sign/delete`
  reads the `artifacts` row inside `withTenant(orgId)` so RLS
  filters cross-org rows out; (2) the storage key prefix matches
  `<orgId>/...`, so even if RLS is misconfigured the S3 key
  itself is keyed by org.
- **AbortSignal.** AWS SDK v3 `send()` accepts `{ abortSignal }`
  in its options object. Each method passes through the caller's
  signal.
- **Idempotency.** `put` generates a fresh `artifactId` each call —
  callers wanting dedup compute their own content-addressable id
  and pass via a future overload. v0 is "every put is a new artifact".
- **Failure mapping.** S3 404 / NoSuchKey → `not-found`. RLS-filtered
  row missing → `not-found` (we cannot distinguish from a true
  not-found without leaking existence). Mismatched orgId on a row
  the caller can see → `tenancy-denied` (only possible if the
  storage key prefix and the metadata row diverge — defensive).
- **Bucket bootstrap.** Constructor option `ensureBucket: true`
  (default true) calls `HeadBucket` and `CreateBucket` if missing.
  Production deployments may set this false and provision the
  bucket with Terraform.
- **Branded IDs.** Artifact IDs emitted as `art-<random>` via
  `randomBytes(8).toString("hex")`. No prefix-by-backend (cf.
  `docker-sbx-`) because artifacts are backend-agnostic by design.

## Definition of Done

A reviewer can run
`pnpm --filter @orcs-to/adapter-storage-minio test` on a machine with
Docker Desktop running and watch the contract suite plus the
integration suite go green against `minio/minio:latest`. Setting
`ORCS_SKIP_STORAGE_INTEGRATION=1` skips the integration block but
still exercises pure-logic tests. `pnpm verify` is green at the
workspace level. Wave-1 e2e still passes.

---

_Generated by Conductor. Review and edit as needed._
