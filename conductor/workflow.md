# Workflow — orcs

## TDD Policy

**Moderate strictness.**

| Area | TDD requirement |
|------|-----------------|
| `packages/core` (primitives, mission model, policy engine) | **Required** — write tests first, London-school mocks for collaborators |
| `packages/policy` (approvals, permissions, budgets) | **Required** — security-critical, untested code is a bug |
| `packages/db` (Drizzle schemas, migrations, RLS policies) | **Required** — schema/migration tests + RLS tests |
| `packages/adapters/*` (MCP, GitHub, Codex, etc.) | **Required at the contract boundary** — mock the third party, test the adapter's `AgentAdapter` / `ToolProvider` contract |
| `apps/api` (Hono routes) | Tests required for any route that mutates state or makes authz decisions |
| `apps/worker` (Temporal workflows) | Tests required for workflow logic; use Temporal's TS test framework |
| `apps/web` (Next.js UI) | Flexible — component tests for non-trivial logic; no TDD ceremony for shadcn assembly |
| `apps/cli` | Tests required for command parsing + side-effect-free logic |

Test runner: **Vitest** (TS-native, fast, jest-compatible API).

## Commit Strategy

**Conventional Commits.**

Format: `<type>(<scope>): <description>`

Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `build`, `ci`, `perf`, `style`, `revert`.

Scopes (examples): `core`, `db`, `policy`, `auth`, `cli`, `web`, `api`, `worker`, `adapter/mcp`, `adapter/github`, `infra`.

Examples:

```
feat(core): introduce Mission primitive with budget + risk-level
fix(adapter/github): handle 422 on PR re-open
refactor(db): split missions table from mission_runs
docs(product): clarify receipt-first documentation rule
chore: bump drizzle to 0.30
```

Breaking changes: append `!` after the type/scope and add a `BREAKING CHANGE:` footer.

```
feat(core)!: rename Run to MissionRun

BREAKING CHANGE: All AgentAdapter implementations must rename
the `Run` import to `MissionRun`.
```

**Changesets** (`.changeset/`) drives version bumps and changelogs across the monorepo. Every PR that changes a published package must include a changeset file.

## Code Review

**Required for non-trivial changes.**

Self-merge OK for:
- Typo fixes, comment clarifications
- Documentation-only changes
- Dependency bumps with green CI
- Test-only additions

Review required for:
- Anything in `packages/core`, `packages/policy`, `packages/db`, `packages/auth`
- Any change that touches a sacred interface (`RunEngine`, `SandboxProvider`, `AgentAdapter`, `AuthProvider`, etc.)
- Any change that modifies authz, RLS policies, secrets handling, or sandbox isolation
- Any change to the Mission/Receipt schema
- Any new adapter

For solo work (no other reviewers available): **24-hour sleep-on-it discipline** before self-merging anything in the "review required" list. Open the PR, sleep, re-read the diff with fresh eyes, then merge.

Once external contributors arrive, the policy hardens to "all changes require review by a maintainer."

## Verification Checkpoints

**After each phase completion.** Tracks decompose into phases; phases decompose into tasks. Verification gates exist between phases, not between tasks.

Phase-end checklist (the human pauses here):
1. All phase tasks complete and tested
2. CI green on the phase branch
3. Receipt-first doc written for any new feature in the phase
4. No new TODOs without an owning issue
5. Manual smoke test of the phase outcome end-to-end
6. Changeset(s) added for any package version bumps

This mirrors the orcs product itself: **risk-based checkpoints, not per-step approvals.** The work practice walks the talk.

## Track Lifecycle

(Conductor track concept — see `tracks.md` for the registry)

```
new-track  →  spec.md  →  plan.md  →  phase 1  ─┐
                                                 ├─ verify  →  phase 2  ─┐
                                                 │                       ├─ verify  → ... → close
                                                 │                       │
                                                 └────────  task ←────────┘
```

A track is closed when:
- All planned phases verified
- Final receipt written (track-level summary in `tracks.md`)
- Any open follow-ups converted to new tracks or issues

## Linting & Formatting

**Biome** (single tool: lint + format). Config in repo root, applied uniformly across all packages.

- `pnpm lint` — Biome check
- `pnpm format` — Biome format-write
- Pre-commit hook (lefthook or simple-git-hooks) runs Biome on staged files
- CI runs `biome ci .` (formatting + linting + import-organization, all errors)

## TypeScript Configuration

Strict everything:

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true
  }
}
```

A shared `tsconfig.base.json` lives at repo root; each package extends it.

## CI

GitHub Actions, single workflow file per concern:

- `ci.yml` — install, biome ci, typecheck, test (matrix on Node LTS)
- `release.yml` — Changesets release on push to `main`
- `e2e.yml` — full mission lifecycle smoke test in Docker Compose (slower, runs on PR label or nightly)

## Branching

- `main` — always deployable
- Feature branches: `feat/<short-name>`, `fix/<short-name>`, `chore/<short-name>`
- No long-lived release branches; releases are tags from `main` via Changesets

## Definition of Done (per task)

A task is done when:
1. Code merged to `main` (or feature branch if part of a phase still in progress)
2. Tests pass (where required by the TDD policy above)
3. Biome + typecheck clean
4. Changeset added if a published package was modified
5. Receipt-first doc updated if user-facing surface changed
6. Track plan.md updated to mark the task complete
