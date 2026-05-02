# Implementation Plan: Repo Skeleton + Sacred Interfaces + Core Primitives

**Track ID:** repo-skeleton_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [ ] Not Started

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

- [ ] Task 4.1: Scaffold `packages/db` with Drizzle, `drizzle-kit`, `pg` (or `postgres-js`), and a `docker-compose.test.yml` running ephemeral Postgres for tests
- [ ] Task 4.2: Author Drizzle schema for tenant root tables: `packages/db/src/schema/orgs.ts` (`organizations`, `memberships`, `users`)
- [ ] Task 4.3: Author Drizzle schema for mission-side tables: `missions.ts`, `mission-runs.ts`, `checkpoints.ts`, `approvals.ts`, `receipts.ts`, `artifacts.ts`
- [ ] Task 4.4: Author Drizzle schema for actor-side tables: `agents.ts`, `clans.ts`, `skills.ts`
- [ ] Task 4.5: Author Drizzle schema for tool/sandbox tables: `tools.ts`, `tool-credentials.ts`, `sandboxes.ts`
- [ ] Task 4.6: Author Drizzle schema for cross-cutting tables: `audit-events.ts`, `usage-events.ts`
- [ ] Task 4.7: Author RLS policies as SQL files in `packages/db/src/policies/*.sql` — one per tenant-scoped table, enabling RLS and creating policies that read `current_setting('orcs.org_id')`
- [ ] Task 4.8: Wire `drizzle-kit` migration generation; commit the initial migration alongside the schema
- [ ] Task 4.9: Author `packages/db/src/queries/` helpers that set the RLS session variable before issuing queries (so route handlers cannot bypass tenancy)
- [ ] Task 4.10: Author RLS integration tests in `packages/db/test/rls.test.ts` — boot ephemeral Postgres, apply migrations + policies, confirm Org A cannot read Org B's missions even with a query that "should" succeed without RLS
- [ ] Task 4.11: Author schema-shape tests confirming Drizzle types match `packages/core` domain types where they overlap (mission status, checkpoint outcome, etc.)
- [ ] Task 4.12: Wire `packages/db` `package.json` scripts: `db:generate`, `db:migrate`, `db:test`

### Verification

- [ ] `pnpm --filter @orcs-to/db test` passes (including RLS integration tests against ephemeral Postgres)
- [ ] Every tenant-scoped table has `org_id`, `created_by`, `created_at`, `updated_at`
- [ ] Every tenant-scoped table has an RLS policy file and `ENABLE ROW LEVEL SECURITY` set
- [ ] `pnpm --filter @orcs-to/db db:generate` produces no diff against committed migrations (schema is source of truth)
- [ ] Cross-tenant isolation test: a query for Org A's missions while session is set to Org B returns empty (not error, not leak)

---

## Phase 5: App Scaffolds + Final Verification

Make Turborepo see the full graph so future tracks can fill apps in without reshaping the repo.

### Tasks

- [ ] Task 5.1: Scaffold `apps/web` — minimal Next.js 15 app (`page.tsx` says "orcs"), wired into the workspace, depends on `@orcs-to/core`
- [ ] Task 5.2: Scaffold `apps/api` — minimal Hono app exposing a `/health` route, wired into the workspace, depends on `@orcs-to/core` and `@orcs-to/db`
- [ ] Task 5.3: Scaffold `apps/worker` — empty Node entry point that imports `@orcs-to/core` providers (placeholder for Temporal worker bootstrap in a later track)
- [ ] Task 5.4: Scaffold `apps/cli` — minimal oclif/Commander entry exposing `orcs --version`, wired into the workspace
- [ ] Task 5.5: Scaffold `packages/sdk`, `packages/auth`, `packages/policy`, `packages/telemetry`, `packages/ui`, `packages/config`, `packages/adapters/*` as empty packages with `package.json` + `src/index.ts` re-exporting from `@orcs-to/core` where relevant — so Turborepo's dependency graph is complete
- [ ] Task 5.6: Add `verify` script at repo root running `turbo run typecheck lint test` across the workspace
- [ ] Task 5.7: Update root `README.md` with the populated repo layout and the `pnpm verify` instruction
- [ ] Task 5.8: Add Changesets entries for `@orcs-to/core` and `@orcs-to/db` initial 0.1.0 releases

### Verification

- [ ] Fresh clone → `pnpm install && pnpm verify` succeeds end-to-end
- [ ] CI green on the merge commit to `main`
- [ ] `pnpm changeset status` shows the planned 0.1.0 releases
- [ ] Repo layout matches `tech-stack.md` exactly
- [ ] A new contributor can read `README.md` + `conductor/index.md` and produce a passing PR that adds a stub adapter without asking shape questions

---

## Final Verification

- [ ] All acceptance criteria from `spec.md` met
- [ ] All five phases verified
- [ ] CI green on `main`
- [ ] `pnpm verify` green on a fresh clone
- [ ] Track-level receipt written to this `plan.md` (commit hash, timing, deviations from plan if any)
- [ ] Track entry in `conductor/tracks.md` updated to status `closed`
- [ ] Follow-up tracks identified and scoped (likely candidates: "Better Auth wiring", "Temporal worker bootstrap", "Docker SandboxProvider", "Mission lifecycle end-to-end smoke test")

---

_Generated by Conductor. Tasks will be marked [~] in progress and [x] complete._
