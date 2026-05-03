# Plan — Release Pipeline (npm + GHCR)

Single phase, executed in one pass. No phase gates — this is plumbing.

## Phase 1 — Ship the pipeline

### Task 1.1 — CI workflow

- Replace `.github/workflows/ci.yml`.
- PR + main push triggers, Node 22 matrix, concurrency-cancel per ref.
- Unit tests on every PR with `ORCS_SKIP_E2E=1` and the per-integration `ORCS_SKIP_*_INTEGRATION=1` flags listed in `turbo.json`'s `tasks.test.env` (`TEMPORAL`, `DOCKER`, `STORAGE`, `DB`, `API`, `AUTH`, `MCP`, `GITHUB`).
- Separate `integration` job gated on `push` to `main`, runs the full suite with no skip flags and Postgres/Temporal as service containers.

### Task 1.2 — Release workflow

- Replace `.github/workflows/release.yml`.
- Trigger on push to `main`.
- Concurrency `release-${{ github.ref }}` with `cancel-in-progress: false`.
- Permissions include `id-token: write` (reserved for future npm Trusted Publishing).
- `changesets/action@v1` with `pnpm changeset version` + `pnpm release` (`changeset publish`), classic `NPM_TOKEN`.

### Task 1.3 — Images workflow

- Create `.github/workflows/images.yml`.
- Tag trigger `v*`.
- Buildx, multi-platform `linux/amd64,linux/arm64`, GHA layer cache, SBOM, provenance.
- `workflow_dispatch` input `amd64_only` for emergency single-arch.
- Matrix: `web`, `api`, `worker`. Tags `:<version>` and `:latest` (when tag is highest semver on default branch).

### Task 1.4 — Package metadata

- Patch every publishable `package.json` under `packages/` and `packages/adapters/` (13 packages).
- Public packages: `repository{type,url,directory}`, `homepage`, `bugs`, `license: Apache-2.0`, `publishConfig.access: public`, `keywords`.
- Internal `packages/ui` and `packages/config`: set `license: Apache-2.0`, `repository.directory`, `homepage`, `bugs`; do not flip `private`.
- Apps (`apps/web`, `apps/api`, `apps/worker`, `apps/cli`) are owned by other tracks and **not touched** by this track.

### Task 1.5 — Root scripts + dry-run

- Add `release:dry-run` to root `package.json` running `changeset publish --dry-run`.

### Task 1.6 — RELEASING.md

- New `RELEASING.md` at repo root. Sections: Required secrets, Claim the npm scope, Claim the GitHub org, What triggers what, First release walkthrough, Troubleshooting (NPM 2FA, GHCR auth, multi-arch fallback, npm Trusted Publishing migration).

### Task 1.7 — Changeset entry

- `.changeset/release-pipeline.md` with empty package map (just changelog text). Documents the pipeline addition without bumping any package — Changesets accepts this as a "no-op" / changelog-only entry.

### Task 1.8 — Verify

- Run `pnpm install` (no-op expected; lockfile unchanged).
- Run `pnpm verify` (typecheck + lint + test) and confirm green.
- Run `pnpm release:dry-run` to validate the publish payload locally.

## Verification

Phase-end checklist:

1. All workflow files validate as YAML (`node -e "require('js-yaml').load(require('fs').readFileSync(...))"` or `actionlint` if installed).
2. `pnpm verify` green across the workspace.
3. `pnpm release:dry-run` exits 0 and reports the expected publishable packages.
4. Every publishable package shows the new metadata in `pnpm pack --dry-run`.
5. RELEASING.md exists and is readable.
6. Track artifacts (spec, plan, metadata, index) committed.

## Out of scope (deferred)

- Cosign signing of images — defer until we have a release-signing identity in GHCR.
- e2e workflow (`e2e.yml` mentioned in `workflow.md`) — ship in a follow-up track once the smoke test is more stable.
- npm Trusted Publishing — migrate once pnpm support stabilises.
