# Implementation Plan: Docs & Trust Signals

**Track ID:** docs-and-trust-signals_20260503

## Phases

### Phase 1 — Track scaffold

- [x] Create `conductor/tracks/docs-and-trust-signals_20260503/{spec,plan,metadata,index}` files

### Phase 2 — Root README + trust signals

- [x] Replace root `README.md` with the launch-grade structure (hero, elevator pitch, quickstart, features-by-plane, architecture diagram, sacred-interfaces table, env table, adapters list, dev, contributing, security, license)
- [x] `CONTRIBUTING.md` (PR process, local dev, how to add an adapter, test/skip-flag patterns)
- [x] `SECURITY.md` (disclosure path, supported versions, OWASP LLM/Agent risk acknowledgments)
- [x] `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1, verbatim)
- [x] `GOVERNANCE.md` (maintainer model, decision-making, ADR/track location)

### Phase 3 — License-header tooling + bulk apply

- [x] `scripts/add-license-headers.mjs` (idempotent walker)
- [x] `scripts/check-license-headers.mjs` (CI-friendly checker)
- [x] `package.json`: add `headers:fix` and `headers:check` scripts
- [x] Run `pnpm headers:fix`; commit the bulk header additions as a single `chore` commit

### Phase 4 — Per-package READMEs

- [x] `@orcs-to/core` README
- [x] `@orcs-to/db` README
- [x] `@orcs-to/sdk` README
- [x] `@orcs-to/auth` README
- [x] `@orcs-to/policy` README
- [x] `@orcs-to/telemetry` README
- [x] `@orcs-to/adapter-claude-code` README
- [x] `@orcs-to/adapter-docker` README
- [x] `@orcs-to/adapter-github` README
- [x] `@orcs-to/adapter-mcp` README
- [x] `@orcs-to/adapter-openrouter` README
- [x] `@orcs-to/adapter-storage-minio` README
- [x] `@orcs-to/adapter-telemetry-otel` README
- [x] `.changeset/docs-and-trust-signals.md` (patch bumps for the published packages that gained a README)

### Phase 5 — Issue + PR templates + dependabot

- [x] `.github/ISSUE_TEMPLATE/bug.md`
- [x] `.github/ISSUE_TEMPLATE/feature.md`
- [x] `.github/ISSUE_TEMPLATE/adapter.md`
- [x] `.github/PULL_REQUEST_TEMPLATE.md`
- [x] `.github/dependabot.yml`

### Phase 6 — Verify + finalize

- [x] `pnpm headers:check` green
- [x] `pnpm verify` green
- [x] Update `metadata.json` with commit list

## Verification

- `pnpm verify` (typecheck + lint + test, workspace-wide) — green
- `pnpm headers:check` — green
- Manual visual review of the rendered README on GitHub (via local preview)
- Issue templates render correctly in the GitHub "New Issue" dropdown
