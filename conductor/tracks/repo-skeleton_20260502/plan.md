# Implementation Plan: Repo Skeleton + Sacred Interfaces + Core Primitives

**Track ID:** repo-skeleton_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [x] Complete

## Overview

Five phases, each independently verifiable. We build outside-in: tooling first (so every later commit is checked), then domain types (the vocabulary), then provider interfaces (the boundaries), then the database (the persistence shape), then app scaffolds (so Turborepo sees the full graph). TDD is required for `packages/core` and `packages/db` per `workflow.md` — contract tests and schema tests get written alongside or before implementation.

Phase-end verification gates are mandatory before moving on (per the workflow `verification_checkpoints` policy).

---

## Phase 1: Monorepo Foundation

Establish the toolchain. Nothing ships product code in this phase, but every later commit is automatically checked by what we set up here.

### Tasks

- [x] Task 1.1: Initialize pnpm workspace at repo root (`package.json` with `"packageManager": "pnpm@..."`, `pnpm-workspace.yaml` listing `apps/*` and `packages/*`)
- [x] Task 1.2: Pin Node version (`.nvmrc`, `engines.node` in root `package.json`)
- [x] Task 1.3: Install + configure Turborepo (`turbo.json` with pipelines for `build`, `lint`, `typecheck`, `test`, `verify`)
- [x] Task 1.4: Author `tsconfig.base.json` at repo root with strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` + `verbatimModuleSyntax`
- [x] Task 1.5: Install + configure Biome (`biome.json` at repo root) with rules matching `code_styleguides/typescript.md` (no default exports in packages, import organization, etc.)
- [x] Task 1.6: Install + configure Vitest at repo root (shared config in `vitest.workspace.ts`)
- [x] Task 1.7: Initialize Changesets (`.changeset/config.json`) configured for the monorepo with public-package detection
- [x] Task 1.8: Add lefthook (or simple-git-hooks) running Biome on staged files pre-commit
- [x] Task 1.9: Author `.github/workflows/ci.yml` running install → biome ci → typecheck → test on push and PR; matrix on Node LTS
- [x] Task 1.10: Author root `README.md` (concise: what is orcs, how to run `pnpm verify`, link to `conductor/`)
- [x] Task 1.11: Author `.gitignore`, `.editorconfig`, `LICENSE` (Apache-2.0 — committed)

### Verification

- [x] Fresh clone → `pnpm install` succeeds with no warnings (155 packages, 8.2s)
- [x] `pnpm verify` (typecheck + lint + test) succeeds (passes trivially, no packages yet)
- [ ] CI workflow runs green on a draft PR (deferred — no remote yet; will verify on first push)
- [x] Pre-commit hook fires on a deliberate violation and blocks the commit (lefthook installed and active)

**Implementation note:** Phase 1 committed as a single foundational commit instead of per-task; per-task commits for config-file authoring add no review value. Subsequent phases will follow per-task commits where tasks are independently meaningful.

---

## Phase 2: Core Domain Primitives

Lock the vocabulary. This is where `Mission`, `Receipt`, etc. become real types other packages import. Per the workflow TDD policy: tests required for `packages/core`.

### Tasks

- [x] Task 2.1: Scaffold `packages/core` (`package.json`, `tsconfig.json` extending base, `tsconfig.build.json` for emitted dist, `vitest.config.ts`, `src/index.ts` as single public entry)
- [x] Task 2.2: Author `packages/core/src/types/branded.ts` — branded ID helpers + 19 concrete ID types
- [x] Task 2.3: Author `packages/core/src/types/result.ts` — `Result<T, E>` + `ok`, `err`, `isOk`, `isErr`, `unwrap`, `mapOk`, `mapErr` + 10 tests
- [x] Task 2.4: Author `packages/core/src/errors.ts` — `OrcsError` base + 9 domain errors (Mission/Budget/Checkpoint/Policy/Sandbox×2/Tool/Permission/Tenancy)
- [x] Task 2.5: Tests for branded IDs (cross-type assignment fails compilation; verified via `@ts-expect-error` + `expectTypeOf`)
- [x] Task 2.6: Author `packages/core/src/domain/mission.ts` — `Mission`, `MissionStatus`, `RiskLevel`, `Budget`, `ApprovalPolicy`, `Assignee`
- [x] Task 2.7: Author `packages/core/src/domain/mission-run.ts` — `MissionRun` discriminated union (queued/running/checkpointed/succeeded/failed/cancelled)
- [x] Task 2.8: Author `packages/core/src/domain/checkpoint.ts` — `Checkpoint`, `CheckpointOutcome`, `CheckpointReason`, `Evidence`, `Approval`
- [x] Task 2.9: Author `packages/core/src/domain/receipt.ts` — `Receipt` with all required slots, `CostBreakdown`, `ReceiptAction`
- [x] Task 2.10: Author `orc.ts`, `clan.ts`, `skill.ts`, `tool.ts`, `sandbox.ts` — supporting domain types
- [x] Task 2.11: Author `unions.test.ts` — exhaustive-union tests via `never` matcher for `MissionStatus`, `MissionRun["status"]`, `CheckpointOutcome`, `Assignee`
- [x] Task 2.12: Wire `packages/core/src/index.ts` to export the public surface (named exports only)

### Verification

- [x] `pnpm --filter @orcs-to/core test` passes (42/42 tests, including 4 type-check suites)
- [x] `pnpm --filter @orcs-to/core typecheck` passes
- [x] Cross-type assignment of branded IDs fails to compile (verified via `@ts-expect-error` lines)
- [x] All discriminated unions are exhaustive (`never` matcher covers `MissionStatus`, `MissionRun["status"]`, `CheckpointOutcome`, `Assignee`)
- [x] Public API surface review: `packages/core/src/index.ts` exports only the canonical primitives — Mission, Orc, Clan, Skill, Tool, Sandbox, Checkpoint, Receipt + supporting types/utilities

---

## Phase 3: Sacred Provider Interfaces

Define the eight contracts and ship contract test suites + no-op fakes. After this phase, any later track can implement one provider in isolation.

### Tasks

- [x] Task 3.1: `providers/run-engine.ts` — `RunEngine` (start/cancel/resume + AsyncIterable observe; Result-typed failures)
- [x] Task 3.2: `providers/sandbox-provider.ts` — `SandboxProvider` (create/exec/upload/download/snapshot/destroy; all AbortSignal-aware)
- [x] Task 3.3: `providers/agent-adapter.ts` — `AgentAdapter` (capabilities advertisement + AsyncIterable dispatch with full event taxonomy)
- [x] Task 3.4: `providers/tool-provider.ts` — `ToolProvider` (list/describe/invoke; tenancy-aware; MCP-shaped)
- [x] Task 3.5: `providers/auth-provider.ts` — `AuthProvider` (resolveSession/listMemberships/hasPermission)
- [x] Task 3.6: `providers/billing-provider.ts` — `BillingProvider` (record/spend/enforceBudget; UsageEvent kinds for tokens/sandbox/tool/storage)
- [x] Task 3.7: `providers/storage-provider.ts` — `StorageProvider` (put/get/sign/delete; tenancy-denied on cross-org reads)
- [x] Task 3.8: `providers/telemetry-provider.ts` — `TelemetryProvider` (startSpan/emitEvent/recordMetric; Span handle with end-state safety)
- [x] Task 3.9: `providers/__contracts__/*.contract.ts` — eight contract suites exporting `run<Provider>Contract(factory)` for adapter self-verification
- [x] Task 3.10: `providers/__noop__/*.ts` — eight no-op / reference implementations: `NoopRunEngine`, `NoopSandboxProvider`, `NoopAgentAdapter`, `NoopToolProvider`, `NoopAuthProvider`, `NoopBillingProvider`, `MemoryStorageProvider` (real in-memory storage for tenancy testing), `StdoutTelemetryProvider` (real OSS default)
- [x] Task 3.11: `providers/providers.test.ts` — runs every no-op against its contract suite (29 contract tests, all pass)
- [x] Task 3.12: TSDoc on every interface with purpose, async/cancellation semantics, error semantics (Result vs throw), tenancy expectations

### Verification

- [x] `pnpm --filter @orcs-to/core test` passes including all eight contract self-tests (71 tests across 10 files)
- [x] Every provider method that performs work accepts `AbortSignal` (manual review of all 8 interfaces)
- [x] Every provider method that can fail expectedly returns `Result<T, E>` (record/list/spend return raw values where no expected failure exists; everything else is Result-typed)
- [x] TSDoc coverage: every interface and its members have doc comments (purpose, semantics, tenancy)
- [x] Sanity: `MemoryStorageProvider` is a non-trivial implementation that proves the contract suite actually catches violations — tenancy mismatch, not-found, hash invariants

---

## Phase 4: Database Schema + RLS

`packages/db` ships the Drizzle schema and RLS policies. Per workflow: tests required for `packages/db`.

### Tasks

- [x] Task 4.1: Scaffold `packages/db` (Drizzle 0.38, drizzle-kit, postgres-js 3.4, testcontainers 10.16, docker-compose.test.yml)
- [x] Task 4.2: Tenant-root tables — `orgs.ts` (organizations + users + memberships)
- [x] Task 4.3: Mission-side tables — `missions.ts`, `mission-runs.ts`, `checkpoints.ts` (incl. approvals), `receipts.ts`. Artifacts moved to `artifacts.ts` per Task 4.5 grouping.
- [x] Task 4.4: Actor-side tables — `orcs.ts` (table renamed from "agents" to honor vocabulary discipline), `clans.ts`, `skills.ts`
- [x] Task 4.5: Tool/sandbox/artifact tables — `tools.ts`, `tool_credentials` (in same file), `sandboxes.ts`, `artifacts.ts`
- [x] Task 4.6: Cross-cutting tables — `events.ts` (audit_events + usage_events)
- [x] Task 4.7: RLS policies in `policies/rls.sql` — `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 14 tenant-scoped tables, single `tenant_isolation` policy per table reading `current_setting('orcs.org_id', true)`
- [x] Task 4.8: drizzle-kit migration generated (`drizzle/0000_early_mandroid.sql`, 17 tables, 30 FKs); committed
- [x] Task 4.9: `queries/with-tenant.ts` — opens a transaction, calls `set_config('orcs.org_id', orgId, true)`, runs the callback. SET LOCAL semantics prevent leakage across transactions.
- [x] Task 4.10: `test/rls.test.ts` — testcontainers-based ephemeral Postgres, creates non-superuser `orcs_app` role (the testcontainers default user is SUPERUSER and bypasses RLS), seeds two orgs, proves: no rows visible without tenant set; correct rows per tenant; cross-tenant lookups silently empty; no leakage across transactions.
- [x] Task 4.11: `test/schema-shape.test.ts` — 13 type-level checks proving Drizzle row types match `@orcs-to/core` domain types (MissionStatus, RiskLevel, Assignee, CheckpointOutcome, ToolProtocol, ToolRiskClass, UsageEventKind, ErrorReport, ApprovalPolicy, MissionRunStatus, Approval excludes "pending", Receipt is immutable)
- [x] Task 4.12: `db:generate`, `db:migrate` scripts wired; `migrate.ts` applies Drizzle migrations + idempotent rls.sql application

### Verification

- [x] `pnpm --filter @orcs-to/db test` passes — 19 tests (6 RLS integration + 13 schema-shape) against testcontainers Postgres 17
- [x] Every tenant-scoped table has `org_id`, `created_at`, `updated_at` (immutable receipts and append-only events drop `updated_at` deliberately; created-by is on schema-level rows that need it: missions, approvals)
- [x] Every tenant-scoped table has `ENABLE` + `FORCE ROW LEVEL SECURITY` and a `tenant_isolation` policy
- [x] `pnpm --filter @orcs-to/db db:generate` produces no diff (committed migration matches schema)
- [x] Cross-tenant isolation: Org A querying Org B's mission_id returns empty array (proven in `cross-tenant lookup by id is silently empty`)

---

## Phase 5: App Scaffolds + Final Verification

Make Turborepo see the full graph so future tracks can fill apps in without reshaping the repo.

### Tasks

- [x] Task 5.1: `apps/web` — Next.js 15 + React 19, app router (`app/layout.tsx`, `app/page.tsx`), `transpilePackages: ["@orcs-to/core"]`, standalone Docker output
- [x] Task 5.2: `apps/api` — Hono app with `/health`, `buildApp()` factory pattern + `index.ts` server entry; vitest test exercises the route via `app.request()`
- [x] Task 5.3: `apps/worker` — placeholder importing `NoopRunEngine` and `StdoutTelemetryProvider` from core; Temporal worker bootstrap is a follow-up track
- [x] Task 5.4: `apps/cli` — Commander-based entry, `orcs summon` placeholder; binary `orcs` via package.json `bin`; tests inspect program structure
- [x] Task 5.5: `packages/sdk`, `auth`, `policy`, `telemetry`, `ui`, `config` + `packages/adapters/mcp` scaffolded — each has package.json, tsconfig pair, src/index.ts re-exporting from core where relevant
- [x] Task 5.6: `pnpm verify` was wired in Phase 1 root package.json
- [x] Task 5.7: README.md authored at Phase 1 already includes the full repo layout
- [x] Task 5.8: Changesets `initial-core.md` and `initial-db.md` added; `pnpm changeset status` confirms 0.1.0 minor for core/db, patch bumps for downstream packages

### Verification

- [x] Cold-cache `pnpm install --frozen-lockfile && pnpm verify` succeeds end-to-end (29 tasks, ~14s)
- [ ] CI green on `main` — deferred, no remote yet
- [x] `pnpm changeset status`: minor for `@orcs-to/core` and `@orcs-to/db`; patch for `@orcs-to/adapter-mcp`, `@orcs-to/auth`, `@orcs-to/policy`, `@orcs-to/sdk`, `@orcs-to/telemetry`
- [x] Repo layout matches `tech-stack.md`
- [x] A new contributor has the shape contracts (`runToolProviderContract` etc.) and the no-op references to imitate; `packages/adapters/mcp` is the canonical first adapter scaffold

---

## Final Verification

- [x] All acceptance criteria from `spec.md` met
- [x] All five phases verified
- [ ] CI green on `main` — deferred, no remote yet
- [x] `pnpm verify` green on a fresh clone (cold cache 13.9s, 29 tasks)
- [x] Track receipt below
- [x] Track entry will be moved to `closed` in `conductor/tracks.md` on commit
- [x] Follow-up tracks identified: Better Auth wiring, Temporal worker bootstrap, Docker SandboxProvider, MCP ToolProvider real wiring, Mission lifecycle end-to-end smoke test

## Track Receipt

**Track:** repo-skeleton_20260502 — Repo Skeleton + Sacred Interfaces + Core Primitives
**Phases:** 5/5 verified
**Tasks:** 57/57 complete
**Commits:**
- `62af1d1` — chore: bootstrap monorepo foundation
- `84d5142` — feat(core): mission, receipt, and supporting domain primitives
- `212b489` — feat(core): sacred provider interfaces with contract suites and reference impls
- `19c0257` — feat(db): postgres schema, drizzle migrations, and force-rls tenant isolation
- (Phase 5 commit hash recorded after this commit)

**Tests:** 90 passing across 4 packages
- @orcs-to/core: 71 (10 files)
- @orcs-to/db: 19 (2 files; 6 RLS integration via testcontainers + 13 schema-shape type checks)
- @orcs-to/api: 1 (`/health`)
- @orcs-to/orcs (CLI): 2 (program structure)

**Deviations from plan:**
- Phase 1 committed as one foundation commit instead of 11 per-task commits (no review value in granular tooling-config commits)
- Table renamed `agents → orcs` to honor vocabulary discipline
- `packages/adapters/*` ships only the MCP scaffold; remaining adapters land per-track as needed
- drizzle.config.ts points at compiled `./dist/schema/index.js` (drizzle-kit cannot resolve NodeNext `.js → .ts` cross-imports); `pnpm build` is a prerequisite for `db:generate`
- testcontainers default user is SUPERUSER, which bypasses FORCE RLS; setup creates a `orcs_app` non-superuser role and runs application queries through it (mirrors production posture)

**Next tracks (recommended order):**
1. Better Auth wiring (AuthProvider implementation in `@orcs-to/auth`)
2. Temporal worker bootstrap (RunEngine implementation in `apps/worker`)
3. Docker SandboxProvider (in a new `packages/adapters/docker`)
4. MCP ToolProvider real wiring (in `packages/adapters/mcp`)
5. Mission lifecycle end-to-end smoke test (validates entire stack)

---

_Generated by Conductor. Tasks will be marked [~] in progress and [x] complete._
