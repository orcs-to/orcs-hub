# Spec — Release Pipeline (npm + GHCR)

## Problem

orcs is going public. We need:

1. A reproducible path from `main` → published npm packages under `@orcs-to/*`.
2. A reproducible path from a release tag → multi-arch Docker images under `ghcr.io/orcs-to/{web,api,worker}` with SBOM and provenance.
3. Fast PR feedback that does not require Docker on the runner, plus a heavier integration job on `main` push.
4. Package metadata (`repository`, `homepage`, `bugs`, `license`, `publishConfig`, `keywords`) consistent across every publishable workspace package, so registries render the right links once we publish.
5. A `RELEASING.md` that walks the user through claiming `@orcs-to` on npm, claiming the `orcs-to` GitHub org, and shipping the first release.

## Out of scope

- Source code changes inside `apps/` or `packages/` (other tracks own those). This track only touches `package.json` metadata and CI surfaces.
- The user-facing README (owned by `team-docs`).
- Renaming or restructuring the existing track registry / task pool / index.

## Solution overview

Three workflow files plus metadata:

### `.github/workflows/ci.yml` (replace existing)

- Trigger: `pull_request` and `push` to `main`.
- Concurrency-cancellable per ref.
- One job `verify` (Node 22 matrix, single value — easy to widen later).
- Steps: checkout → pnpm 9.15.0 setup → Node 22 setup with `cache: pnpm` → `pnpm install --frozen-lockfile` → build → lint → typecheck → unit tests with `ORCS_SKIP_E2E=1` and the per-integration `ORCS_SKIP_*_INTEGRATION=1` flags (the names listed in `turbo.json`'s `tasks.test.env` allowlist) so PRs do not need Docker.
- A second job `integration` runs only on `push` to `main`; it brings up the Temporal compose stack as a service plus a Postgres service container, then runs the full test matrix without the skip flags. Decision: **PRs run unit tests only; main push runs unit + integration**. Documented in RELEASING.md.

### `.github/workflows/release.yml` (replace existing)

- Trigger: `push` to `main`.
- Concurrency: `release-${{ github.ref }}`, no cancel-in-progress (we never want a release run interrupted).
- Permissions: `contents: write`, `pull-requests: write`, `id-token: write` (id-token reserved for future npm Trusted Publishing migration once pnpm + npm support it cleanly).
- Steps: checkout (full depth) → pnpm setup → Node 22 setup with `registry-url: https://registry.npmjs.org` → install → build → `changesets/action@v1` configured with `version: pnpm changeset version` and `publish: pnpm release`.
- Uses classic `NPM_TOKEN` for now (pnpm's npm Trusted Publishing story is still maturing — we leave `id-token: write` enabled so we can flip without editing the workflow). Documented in RELEASING.md.
- On successful publish, the action writes git tags `vX.Y.Z` per published package (Changesets default behaviour), which is what `images.yml` keys off.

### `.github/workflows/images.yml` (new)

- Trigger: `push` of tags matching `v*`.
- One matrix job over `{web, api, worker}`, building each from the **repo root context** with the per-app Dockerfile.
- Login to `ghcr.io` using the workflow's `GITHUB_TOKEN` (`packages: write` permission).
- Use Buildx with `cache-from: type=gha,scope=<image>` and `cache-to: type=gha,mode=max,scope=<image>` for layer caching across runs.
- Multi-platform: `linux/amd64,linux/arm64`. Acceptance allows shipping amd64-only if the matrix exceeds 15 min — we ship amd64+arm64 in the workflow file, document the fallback knob in RELEASING.md, and add a `images-amd64-only` boolean input on `workflow_dispatch` for emergency single-arch releases.
- Tagging via `docker/metadata-action@v5`: `:<version>` from the tag (stripping the leading `v`) plus `:latest` when the tag is the highest semver on `main`.
- SBOM (`sbom: true`) and provenance (`provenance: mode=max`) via `docker/build-push-action@v6` defaults.

### Verification dry-run

Root `package.json` gets `release:dry-run` → `pnpm changeset publish --dry-run`, used by maintainers to validate the publish payload without hitting the registry.

### Package metadata

Every publishable package's `package.json` gains:

```jsonc
{
  "license": "Apache-2.0",
  "repository": {
    "type": "git",
    "url": "https://github.com/orcs-to/orcs-hub.git",
    "directory": "<relative path>"
  },
  "homepage": "https://github.com/orcs-to/orcs-hub#readme",
  "bugs": "https://github.com/orcs-to/orcs-hub/issues",
  "publishConfig": { "access": "public" },
  "keywords": ["orcs", ...]
}
```

Published packages (those without `private: true`):

- `@orcs-to/core`
- `@orcs-to/db`
- `@orcs-to/auth`
- `@orcs-to/policy`
- `@orcs-to/telemetry`
- `@orcs-to/sdk`
- `@orcs-to/adapter-claude-code`
- `@orcs-to/adapter-docker`
- `@orcs-to/adapter-github`
- `@orcs-to/adapter-mcp`
- `@orcs-to/adapter-openrouter`
- `@orcs-to/adapter-storage-minio`
- `@orcs-to/adapter-telemetry-otel`

**App package.jsons are out of this track's lane.** `apps/cli/package.json` is owned by `team-demo`; `apps/web` and `apps/api` are owned by `team-defaults`; `apps/worker` is left alone for the worker owners. Whichever track flips the CLI from `private: true` to public will add its own metadata block at that time. The `@orcs-to/orcs` CLI also stays in `.changeset/config.json`'s `ignore` list until that flip happens.

The two internal packages we *do* own (`@orcs-to/ui`, `@orcs-to/config`) stay `private: true` — they are not published — but we still set `license`, `repository.directory`, `homepage`, and `bugs` so workspace tooling renders the right paths and so future flips to public are one-line changes.

## Acceptance criteria

- [ ] `.github/workflows/ci.yml`, `release.yml`, `images.yml` exist, are valid YAML, and pass `pnpm dlx @action-validator/cli` (or `actionlint` if installed locally — best-effort).
- [ ] Every publishable `package.json` has `repository`, `homepage`, `bugs`, `license: Apache-2.0`, `publishConfig.access: public`, and a `keywords` array.
- [ ] Internal/private package.jsons (web, api, worker, ui, config) have `repository.directory` set so workspace tooling renders the right paths.
- [ ] `RELEASING.md` exists at repo root and documents: secrets to set, npm scope claim, GHCR org claim, what triggers what, first-release walkthrough, and the multi-arch fallback.
- [ ] Root `package.json` exposes `release:dry-run`.
- [ ] `pnpm verify` is green workspace-wide.
- [ ] Wave-1 e2e smoke is unaffected (this track does not touch source).

## Risks / open issues

- npm Trusted Publishing for pnpm: the `pnpm publish` flow does not yet emit OIDC provenance reliably. We keep `id-token: write` reserved and document the migration in RELEASING.md.
- arm64 build time on hosted runners: if the matrix exceeds 15 min, RELEASING.md documents the `workflow_dispatch` `amd64_only` knob.
- The `orcs-to` GitHub org and `@orcs-to` npm scope are not yet claimed by the user. The workflows assume they will be; if either name is taken, every reference to `orcs-to` must be renamed (single search-and-replace).
