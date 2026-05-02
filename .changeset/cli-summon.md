---
"@orcs-to/orcs": minor
---

Implement the headline `orcs summon` install path.

`@orcs-to/orcs`
- `summon` brings up the full local stack (postgres, temporal, minio, jaeger, web, api, worker) with one command. Generates `docker-compose.orcs.yml` in the user's CWD, runs preflight checks (Docker reachable, Node ≥ 22, optional pnpm), builds or pulls images, polls every service until healthy, runs `@orcs-to/db` migrations + RLS policies, provisions a default `demo@orcs.to` user via Better Auth signup with a fresh random password, and opens `http://localhost:3000` in the default browser. `--yes` skips confirmation; `--no-browser` skips the browser open; `--file <path>` overrides the compose file location.
- `down` stops the stack via `docker compose down`; `--volumes` also wipes named volumes. Preserves data by default so re-running `summon` resumes the previous database.
- `status` renders a colored health table from `docker compose ps --format json`, parsing both ndjson (modern compose) and array (older compose) shapes.
- Detects the orcs-hub workspace by `pnpm-workspace.yaml + conductor/` and switches the compose generator to local `build:` blocks pointing at `apps/{web,api,worker}/Dockerfile` so contributors iterate without publishing images. Outside the workspace the generator emits `ghcr.io/orcs-to/{web,api,worker}:0.1.0` image tags (TODO: registry release).
- New CLI dependencies: `execa` 9, `open` 10, `js-yaml` 4, `picocolors`. All Result-typed at command boundaries; failures render as `error: <message>` with non-zero exit.
- Dry-run snapshot test pins the generated compose YAML; mock-collaborator tests cover the full summon sequence (preflight, build, up, wait-healthy, migrate, bootstrap user, browser open) without touching Docker.

`apps/web`, `apps/api`, `apps/worker`
- New multi-stage Dockerfiles based on `node:22-alpine`. The web image ships the Next.js standalone bundle (already enabled via `next.config.mjs`'s `output: "standalone"`); the api/worker images use `pnpm deploy --prod` to package only production deps. Workspace `.dockerignore` excludes test artifacts and conductor docs.
