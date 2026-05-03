# Releasing orcs

This document is the operator's manual for shipping orcs to the public registries.

orcs publishes to two places:

| Surface | Registry | What ships | Trigger |
|---------|----------|------------|---------|
| npm packages | `https://registry.npmjs.org` under `@orcs-to/*` | All publishable workspace packages (`packages/*`, `packages/adapters/*`) | Merging the Changesets "Version Packages" PR into `main` |
| Docker images | `ghcr.io/orcs-to/{web,api,worker}` | The three runtime apps as multi-arch images (`linux/amd64`, `linux/arm64`) with CycloneDX SBOM + SLSA provenance attestations | Git tags matching `v*` (created automatically by `changeset publish` during the npm release) |

## TL;DR — What happens on every push

```
push to main
   ├── ci.yml          ─→ verify (build/lint/typecheck/unit) on every PR + main
   │                    └── integration (Postgres + Temporal services) on main only
   │
   └── release.yml     ─→ Changesets:
                          ├── pending changesets present → opens/updates "Version Packages" PR
                          └── Version Packages PR merged → publishes to npm + creates v* tags
                                                            │
                                                            ▼
                                                       images.yml fires on v* tag push
                                                       └── builds + pushes multi-arch images to GHCR
                                                           (with SBOM + provenance)
```

## One-time setup (before the first release)

### 1. Claim the npm scope `@orcs-to`

Run this from any machine signed in to the npm account that will own publishing:

```bash
# Check whether the scope is already taken
npm access list packages @orcs-to 2>/dev/null || echo "scope not yet claimed"

# Create the org (free tier is fine for OSS — published packages must be public)
npm org create orcs-to

# Generate an automation token (granular access token: read+publish, no 2FA prompt)
# Settings → Access Tokens → Generate New Token → "Granular Access Token"
#   Permissions: Read and write
#   Packages and scopes: @orcs-to/*
#   Expiration: 1 year, with a calendar reminder to rotate
```

If `npm org create orcs-to` fails because the name is taken, every reference to `@orcs-to` and `orcs-to` in this repo (package names, `repository.url`, `images.yml` namespace) needs to be renamed in lockstep. Pick the new name first and search-and-replace before continuing.

### 2. Claim the GitHub org `orcs-to`

1. https://github.com/organizations/new — create the `orcs-to` organisation.
2. Transfer or fork this repo into `orcs-to/orcs-hub`.
3. Under Org Settings → Packages, ensure:
   - Container registry is enabled.
   - Package creation policy: any member can create packages (or restrict as desired — releases run as `github-actions[bot]`).
4. Under Org Settings → Actions → General, ensure workflows can write packages (`Workflow permissions` → **Read and write permissions**, or leave default and rely on per-job `permissions:` blocks — the workflows in this repo declare `packages: write` explicitly).

### 3. Configure repository secrets

Repo Settings → Secrets and variables → Actions:

| Secret | Used by | How to get it |
|--------|---------|---------------|
| `NPM_TOKEN` | `release.yml` | The granular access token from step 1. Paste the value, no prefix. |

That's it for secrets. `GITHUB_TOKEN` is provided by the runner automatically and has the `packages: write` + `contents: write` permissions our workflows request.

### 4. Branch protection on `main`

Settings → Branches → Branch protection for `main`:

- Require pull request reviews (at least 1).
- Require status checks: `Verify (Node 22)` from `ci.yml`.
- Require linear history (recommended — keeps changeset history clean).
- Allow GitHub Actions to push (the Changesets action needs to push the Version Packages PR branch). The `changesets/action@v1` uses the workflow's `GITHUB_TOKEN`; if you tighten branch protection further you may need to use a PAT — see https://github.com/changesets/action#with-publishing.

## What triggers what

| Trigger | Workflow | Result |
|---------|----------|--------|
| PR opened/updated against `main` | `ci.yml → verify` | Build, lint, typecheck, unit tests (no Docker required — tests run with `ORCS_SKIP_E2E=1` plus the per-integration `ORCS_SKIP_*_INTEGRATION=1` flags listed in `turbo.json`'s `tasks.test.env`). |
| Push to `main` | `ci.yml → verify` + `ci.yml → integration` | Same as PR plus a second job that brings up Postgres as a service container and the Temporal compose stack, then re-runs the test suite without skip flags. |
| Push to `main` | `release.yml` | Changesets either opens/updates the "Version Packages" PR (if there are pending `.changeset/*.md` files) or, if the merge commit is the Version Packages PR being merged, runs `pnpm release` (= `changeset publish`) which bumps versions, creates one `vX.Y.Z` git tag per published package, pushes those tags, and publishes to npm. |
| `v*` git tag push | `images.yml` | Builds `apps/{web,api,worker}` from the repo-root context, pushes multi-arch images to GHCR with `:<version>`, `:<major>.<minor>`, `:<major>`, and `:latest` tags, plus CycloneDX SBOM + SLSA provenance attestations. |
| Manual (`workflow_dispatch`) on `images.yml` | `images.yml` | Same as above, with optional `amd64_only: true` for emergency single-arch releases and an optional `tag` override. Useful when arm64 emulation pushes the build over 15 min on hosted runners. |

## First-release walkthrough

The first time you publish, you are taking 13 packages from `0.0.0` to their first real version. The recommended sequence:

1. **Decide on initial versions.** Most projects start every package at `0.1.0`. If you want them all aligned, write a single changeset that bumps every published package to `0.1.0`:

   ```bash
   pnpm changeset
   # Select all packages with space → choose "minor" → describe as "Initial public release."
   ```

   Alternatively, hand-write `.changeset/initial-release.md` with the package list explicitly.

2. **Validate the publish payload locally.**

   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm release:dry-run
   ```

   This runs `changeset publish --dry-run`. **Important caveat**: Changesets' `--dry-run` still talks to the npm registry to check whether each package exists. Until you have actually claimed the `@orcs-to` scope and published the packages once, the dry-run will exit non-zero with a stack of `E404 Not Found` lines. That output is still useful — the list of packages it tried to publish is exactly the list that the real release will publish. Verify that:

   - Every package you expect to publish is in the failure list.
   - **No** private package (web, api, worker, ui, config, cli) appears in the list.
   - The reported version matches what `changeset version` would compute (`0.1.0` for the initial release).

   Once the scope is claimed and the first release is out, subsequent dry-runs report cleanly with no errors.

   If a package shows up that you don't expect, double-check `.changeset/config.json`'s `ignore` list and the `private` flag in that package's `package.json`.

3. **Verify what each package will ship.**

   ```bash
   # From the package directory:
   cd packages/core
   pnpm pack --dry-run
   ```

   Confirms the file list (must include `dist/` and `src/`) and the metadata block (homepage, bugs, repository, license, keywords).

4. **Open + merge a release PR (or push directly to `main` if branch protection allows).** Push the changesets file. The `release.yml` run will open a "Version Packages" PR.

5. **Merge the Version Packages PR.** The next `release.yml` run will:
   - Apply the version bumps + regenerate changelogs.
   - Run `pnpm release` (= `changeset publish`).
   - For each published package, push a git tag `<package-name>@X.Y.Z` *and*, because Changesets is configured for fixed/linked groups (none here), per-package tags.
   - For the meta version, the workflow also creates the `vX.Y.Z` GitHub Release that `images.yml` keys off.

6. **Watch `images.yml`.** It fires on each `v*` tag push and pushes to GHCR. First runs are slow (no cache); subsequent runs are 3-10 min thanks to GHA layer cache.

7. **Verify the published artifacts.**

   ```bash
   # npm
   npm view @orcs-to/core
   npm view @orcs-to/sdk
   npm view @orcs-to/adapter-claude-code

   # GHCR
   docker pull ghcr.io/orcs-to/api:latest
   docker pull ghcr.io/orcs-to/web:latest
   docker pull ghcr.io/orcs-to/worker:latest
   ```

8. **Smoke test.** Pull the images locally and bring them up via `docker compose` (or `npx @orcs-to/orcs summon` once the CLI is also published). Confirm the published `:latest` images run end-to-end.

## Day-to-day release flow

Once the first release is out, the loop is:

```bash
# 1. Make changes, open PR.
# 2. Add a changeset describing the user-visible change:
pnpm changeset
# 3. Merge the PR. release.yml opens / updates the "Version Packages" PR.
# 4. Merge the "Version Packages" PR when ready to ship.
# 5. release.yml publishes to npm, creates v* tags.
# 6. images.yml builds + pushes the new images.
```

Use `pnpm changeset:status` to see what would be released next.

## Troubleshooting

### "401 Unauthorized" from npm during release

The `NPM_TOKEN` secret is missing, expired, or scoped incorrectly. Regenerate from npmjs.com → Access Tokens with **publish** scope on `@orcs-to/*` and replace the secret.

### "denied: permission_denied" from GHCR during images.yml

The `packages: write` permission is missing or the org's package settings forbid Actions from creating packages. Check Org Settings → Packages and Repo Settings → Actions → Workflow permissions.

### Multi-arch build is too slow (>15 min)

Two options:

1. **One-off**: trigger `images.yml` via Run Workflow → set `amd64_only: true`. Ships only `linux/amd64` for that release.
2. **Permanent**: edit `.github/workflows/images.yml` and either (a) drop `linux/arm64` from the `Compute platforms` step's default branch, or (b) self-host a runner on arm64 hardware (Linux on Apple Silicon or AWS Graviton) and add it to the matrix.

We deliberately **did not** drop arm64 by default — Apple Silicon laptops are common in the dev audience. Self-hosting an arm64 runner is the right long-term answer.

### npm Trusted Publishing migration

`release.yml` already declares `permissions: id-token: write` so that when pnpm + npm finalise their OIDC trusted-publishing flow, the migration is a one-line change: drop `NPM_TOKEN` from the action's `env`, add `npm: trustedPublishing: true` (or whatever flag npm settles on), and remove the `NPM_TOKEN` secret. Track progress at https://docs.npmjs.com/trusted-publishers and https://github.com/pnpm/pnpm/issues — this section will be updated once the path is supported.

### A package was published with the wrong version

Don't try to unpublish — npm allows it within 72h but it breaks downstream installs. Instead:

1. Bump again with a follow-up changeset (e.g. patch the bug or revert).
2. Use `npm deprecate @orcs-to/<name>@X.Y.Z 'use X.Y.Z+1 instead'` to discourage the bad version.

### A v* tag was created but images.yml didn't run

GHA does not fire on tags pushed by Actions when using the default `GITHUB_TOKEN` (this is a GitHub safety mechanism to prevent infinite loops). The `release.yml` workflow uses the default token, so tag-triggered workflows in the same repo will fire — *but only if the tag push uses a different actor*. If you observe missing image runs, manually trigger `images.yml` via Run Workflow with the `tag` input set to the published version, or re-tag locally and `git push --tags` from your laptop.

The Changesets action invokes `npm publish` via the workflow's `GITHUB_TOKEN`, but the tag push happens through the action's git operations and *does* fire downstream tag-triggered workflows in current versions of `changesets/action@v1`. If a future regression breaks this, swap `GITHUB_TOKEN` in `release.yml`'s checkout step for a fine-grained PAT with `contents: write` and `actions: write`.

## Reference

- Changesets docs: https://github.com/changesets/changesets
- Changesets action: https://github.com/changesets/action
- pnpm publish: https://pnpm.io/cli/publish
- Buildx multi-platform: https://docs.docker.com/build/building/multi-platform/
- GHCR: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry
- SLSA build provenance: https://slsa.dev/spec/v1.0/provenance
