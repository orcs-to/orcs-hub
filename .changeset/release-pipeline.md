---
---

ci(release): add npm publish + GHCR images workflows, package metadata, RELEASING.md (release-pipeline_20260503)

Adds the public-release pipeline:

- `.github/workflows/ci.yml` — PRs run unit tests with `ORCS_SKIP_*=1`; main push runs full integration with Postgres + Temporal services.
- `.github/workflows/release.yml` — Changesets two-phase flow on push to `main` (open Version PR, then publish to npm with `NPM_TOKEN` once merged).
- `.github/workflows/images.yml` — on `v*` tags, builds `apps/{web,api,worker}/Dockerfile` from the repo root context, pushes multi-arch (`linux/amd64,linux/arm64`) to `ghcr.io/orcs-to/{web,api,worker}` with GHA layer cache, CycloneDX SBOM, and SLSA provenance.
- Repository / homepage / bugs / license / publishConfig / keywords metadata across every publishable package (`@orcs-to/core`, `@orcs-to/db`, `@orcs-to/auth`, `@orcs-to/policy`, `@orcs-to/telemetry`, `@orcs-to/sdk`, and all seven adapters under `@orcs-to/adapter-*`).
- Root `pnpm release:dry-run` for local publish-payload validation.
- `RELEASING.md` setup checklist + first-release walkthrough.

This entry intentionally bumps no packages — it is changelog-only documentation of the pipeline addition.
