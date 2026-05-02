# Specification: `orcs summon` — one-command local stack

**Track ID:** cli-summon_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Implement `npx @orcs-to/orcs summon [--yes]` so a fresh machine with Docker installed can boot the entire orcs control plane (postgres, temporal, minio, jaeger, web, api, worker), run migrations + RLS policies, provision a default org + user, and open the Web UI in the default browser. Add `orcs down` to tear down the stack and `orcs status` to report container health.

This is the OSS killer install path — `npx @orcs-to/orcs summon --yes` is the headline feature in `conductor/product.md`. Everything that prevents a five-minute happy path lives in this track.

## Context

`apps/cli` currently exposes a stub `summon` command via Commander. Two existing compose files (`docker-compose.temporal.yml`, `packages/db/docker-compose.test.yml`) cover slices of the stack. The CLI needs to:

1. **Generate** a unified `docker-compose.orcs.yml` containing every service the v0 product requires.
2. **Pre-flight** check: Docker reachable, Node ≥ 22, pnpm available (only relevant in the local-build path; pulled-image path skips pnpm).
3. **Build vs pull** images: when run inside the orcs-hub workspace (`pnpm-workspace.yaml` + `conductor/` markers present) build the `web/api/worker` images locally via `docker compose build`. When run from a user's project directory, pull `ghcr.io/orcs-to/{web,api,worker}:0.1.0` (registry tag does not exist yet — leave a clear TODO and document in README).
4. **Boot** the stack with `docker compose up -d`, polling each service's health until ready (or timing out).
5. **Migrate** the database via `@orcs-to/db`'s `db:migrate` script.
6. **Bootstrap** an org and admin user via Better Auth signup HTTP endpoint, printing the credentials so the user can log in.
7. **Open** the Web UI (`http://localhost:3000`) in the default browser cross-platform via `open`.
8. With `--yes`, skip all prompts. Without it, prompt before destructive actions (port conflicts, image pulls).
9. `orcs down` runs `docker compose -f docker-compose.orcs.yml down` (preserves volumes by default; `--volumes` flag wipes them).
10. `orcs status` queries `docker compose ps --format json` and tabulates each service's health.

## User Story

- **As a developer evaluating orcs**, I want to run `npx @orcs-to/orcs summon --yes` and have a working control plane in my browser within minutes, so I can decide whether orcs solves my problem before reading documentation.
- **As an orcs maintainer iterating on the stack**, I want `orcs summon` to detect that I'm inside the workspace and build images from my local source, so I do not have to publish + pull a new image for every iteration.
- **As a user finished with the demo**, I want `orcs down` to stop the containers cleanly and `orcs down --volumes` to also wipe the database, so I can re-summon a fresh stack without manual `docker volume rm` work.

## Acceptance Criteria

- [ ] `npx @orcs-to/orcs summon --yes` works end-to-end on a fresh machine with Docker installed; the Web UI opens automatically and displays the login screen.
- [ ] `orcs summon --yes` is idempotent: running it twice in a row is safe (no duplicate orgs, no migration errors, containers re-attached if already running).
- [ ] `apps/cli/src/commands/summon.ts`, `commands/down.ts`, `commands/status.ts` exist with named exports and are registered in `program.ts`.
- [ ] `apps/cli/src/lib/compose.ts` returns the compose document as a JS object and serializes it to YAML; a snapshot test pins the structure.
- [ ] `apps/cli/src/lib/docker-cli.ts` wraps `docker compose` via `execa`; thin enough to mock in unit tests.
- [ ] `apps/cli/src/lib/preflight.ts` returns a typed `Result<PreflightOk, PreflightFailure>` for Docker/Node/pnpm checks.
- [ ] `apps/cli/src/lib/browser.ts` exposes a `openInBrowser(url)` function backed by `open` 10.x; cross-platform, no-op in CI when `CI=1`.
- [ ] `apps/web/Dockerfile`, `apps/api/Dockerfile`, `apps/worker/Dockerfile` exist; multi-stage builds against `node:22-alpine`; `pnpm install --frozen-lockfile` for build, production deps only in the runtime stage.
- [ ] CLI tests cover: program command registration, dry-run compose generation (snapshot), preflight failure shapes, browser open as no-op when `CI=1`.
- [ ] README has a `## Quickstart` section pointing to `npx @orcs-to/orcs summon --yes`.
- [ ] `.changeset/cli-summon.md` minor for `@orcs-to/orcs`.
- [ ] `pnpm verify` green workspace-wide; wave-1 e2e smoke (`mission-lifecycle-smoke_20260502`) still passes.

## Dependencies

- `repo-skeleton_20260502` (closed) — `@orcs-to/orcs` CLI scaffold.
- `temporal-worker_20260502` (closed) — provides `docker-compose.temporal.yml` as a reference shape.
- `better-auth_20260502` (closed) — Better Auth signup endpoint for default user provisioning.

This track does **not** depend on the parallel storage / otel / fetch tracks. Stays in `apps/cli/`, `apps/*/Dockerfile`, root README, root changeset, and `conductor/tracks/cli-summon_20260502/`.

## Out of Scope

- **Published `ghcr.io/orcs-to/*` images.** v0 leaves the TODO; the local-build path is the only working path until a registry release ships.
- **Multi-host deployment.** `orcs summon` is single-host docker compose; k8s manifests live in a future infra track.
- **TLS / domain config.** Stack listens on `http://localhost:*`; HTTPS is a hosted-orcs concern.
- **Default org seeding beyond one user.** Subsequent users sign up through the UI.
- **Auto-update of the stack.** `orcs upgrade` is a future track.
- **Windows-specific paths beyond cross-platform `execa` + `open` defaults.** Test matrix covers macOS + Linux primarily.

## Technical Notes

- **No default exports** in any new module — kebab-case filenames, named exports, `.js` extensions on imports per `conductor/code_styleguides/typescript.md`.
- **Compose generation.** `lib/compose.ts` returns a typed object; `js-yaml` 4.x serializes it. The CLI writes the file to the user's CWD on first invocation if absent.
- **Image tags.** Constants in one place (`lib/compose.ts`): `IMAGE_TAGS = { web: "ghcr.io/orcs-to/web:0.1.0", api: ..., worker: ... }`. `IS_WORKSPACE_BUILD` toggles to `build:` blocks pointing at the local Dockerfiles.
- **Healthchecks.** Postgres → `pg_isready`; Temporal → `tctl cluster health`; MinIO → `curl -f http://localhost:9000/minio/health/ready`; Jaeger → `wget --spider http://localhost:16686/`; api → `curl http://localhost:3001/healthz`; web → `wget --spider http://localhost:3000/`.
- **Default credentials.** `summon` prints `email=demo@orcs.to`, `password=<generated 16-char>` (random, not hardcoded). Stored nowhere except the user's terminal.
- **Better Auth signup.** POST `http://localhost:3001/api/auth/sign-up/email` with email + password + name. If the user already exists (idempotent re-run), the failure is detected and printed instead of erroring.
- **Browser open.** `open` package handles macOS/Linux/Windows. Skipped when `CI=1` or `--no-browser` flag.
- **Result types** at command boundaries — every command returns `Promise<Result<void, CommandFailure>>`; a top-level `runCommand(promise)` translates failures to colored stderr + non-zero exit.
- **Color output.** `picocolors` (lightweight, no Chalk weight). Disabled when `NO_COLOR` is set.
- **`execa` 9.x.** ESM-native; no callback API; `execa("docker", ["compose", ...])`.
- **Dockerfiles.** Each app: `FROM node:22-alpine` build stage → `pnpm install --frozen-lockfile` → `pnpm --filter <pkg> build` → `node:22-alpine` runtime stage with only `dist/` + `package.json` + production `node_modules`. `apps/web` uses `next.config.mjs`'s existing `output: "standalone"` so the `.next/standalone` bundle is the runtime layer.
- **No CLI access to secrets.** The default-user password is generated locally; never hardcoded in source. `.env` files are not generated by the CLI in v0 — env passes through compose.

## Definition of Done

A reviewer can:
1. Pull the branch, run `pnpm install && pnpm verify` and see green.
2. From the workspace root: `pnpm --filter @orcs-to/orcs build && node apps/cli/dist/index.js summon --yes` brings up the stack, runs migrations, prints credentials, opens `http://localhost:3000`.
3. `node apps/cli/dist/index.js status` lists every container with a health column.
4. `node apps/cli/dist/index.js down` stops the stack; `down --volumes` wipes data.
5. Read `apps/cli/src/commands/summon.ts` and follow the boot sequence end-to-end without referring to docker docs.

---

_Generated by Conductor. Review and edit as needed._
