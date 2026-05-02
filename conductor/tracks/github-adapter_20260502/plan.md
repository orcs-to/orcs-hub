# Implementation Plan: GitHub Adapter

**Track ID:** github-adapter_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [x] Complete

## Overview

Three short phases. Phase 1 lands the schema + migration so downstream code has a real table to insert into. Phase 2 builds the adapter package (deterministic mapping, signature verification, Octokit-backed helpers, contract-style unit tests). Phase 3 wires the webhook route in `apps/api` and proves the round-trip in a route-level test.

Per `workflow.md` adapter rule: tests required at the contract boundary (mock Octokit; assert on interactions). Per `code_styleguides/typescript.md`: named exports, kebab-case files, `.js` extensions, branded IDs at trust boundaries, Result types for expected failures, AbortSignal plumbing.

---

## Phase 1: Schema + Migration

Persist the mission ↔ issue link in a side-table.

### Tasks

- [x] Task 1.1: Add `packages/db/src/schema/mission-github-links.ts` (orgId, missionId PK + FK cascade, owner, repo, issueNumber, prNumber nullable, timestamps; unique constraint on `(org_id, owner, repo, issue_number)`).
- [x] Task 1.2: Re-export from `packages/db/src/schema/index.ts`.
- [x] Task 1.3: Generate Drizzle migration via `pnpm --filter @orcs-to/db db:generate` (after `build`).
- [x] Task 1.4: Append `mission_github_links` to `src/policies/rls.sql` with `tenant_isolation` policy.
- [x] Task 1.5: Add `.changeset` patch entry for `@orcs-to/db`.

### Verification

- [x] `pnpm --filter @orcs-to/db build` clean.
- [x] Migration file present in `packages/db/drizzle/0002_*.sql`.
- [x] RLS file lists the new table.

---

## Phase 2: Adapter Package

Build `@orcs-to/adapter-github` with deterministic mapping + Octokit helpers + signature verification.

### Tasks

- [x] Task 2.1: Scaffold `packages/adapters/github/` (`package.json` minor 0.1.0, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`).
- [x] Task 2.2: Author `src/types.ts` — `GitHubRef`, `GitHubAdapterFailure`, `MapMissionFailure`, `GitHubIssueEvent` shape (subset of the GitHub `issues` payload we actually consume).
- [x] Task 2.3: Author `src/map-issue-to-mission.ts` — pure deterministic function. Tests cover happy path, missing body, custom dispatch label, unsupported actions.
- [x] Task 2.4: Author `src/verify-signature.ts` — wrapper around `@octokit/webhooks` `verify` that returns a `Result`. Tests cover valid signature, invalid signature, malformed signature header.
- [x] Task 2.5: Author `src/github-adapter.ts` — `GitHubAdapter` class with `commentOnIssue`, `openPullRequest`, `setIssueLabel`. Octokit injected via constructor for testability. Tests use a mock Octokit double and assert on interactions (London-school).
- [x] Task 2.6: Author `src/index.ts` — named re-exports.
- [x] Task 2.7: Add `.changeset` minor entry for `@orcs-to/adapter-github`.

### Verification

- [x] `pnpm --filter @orcs-to/adapter-github test` green.
- [x] `pnpm --filter @orcs-to/adapter-github typecheck` clean.
- [x] No file > 500 lines; all named exports; kebab-case filenames.

---

## Phase 3: Webhook Route + Wiring

Mount the route in `apps/api` and prove the round-trip end-to-end inside Vitest.

### Tasks

- [x] Task 3.1: Author `apps/api/src/routes/webhooks-github.ts` — POST handler that reads raw body, verifies signature, parses event, resolves orgId via `GITHUB_REPO_ORG_MAP`, calls `mapIssueToMission`, inserts both rows inside `withTenant`, returns 202.
- [x] Task 3.2: Add the single `app.route("/webhooks/github", buildGithubWebhookRoutes(deps))` line in `apps/api/src/app.ts`. Extend `BuildAppInput` with an optional `githubWebhook` config block (when omitted, the route is not mounted).
- [x] Task 3.3: Tests in `apps/api/src/routes/webhooks-github.test.ts` — covers: valid signed payload with dispatch label → mission inserted; valid signed payload without dispatch label → 204 (no-op); invalid signature → 401; unknown repo → 404; non-issues event → 204. DB layer mocked with an in-memory `MissionsRepository` test double.
- [x] Task 3.4: Add `.changeset` patch entry for `@orcs-to/api`.
- [x] Task 3.5: README updates — package README + a "GitHub" section in `apps/api`'s setup notes (or root README if `apps/api` has no README yet).

### Verification

- [x] `pnpm --filter @orcs-to/api test` green; new tests covered.
- [x] `pnpm verify` workspace-wide clean.
- [x] Wave-1 e2e smoke (`mission-lifecycle-e2e.test.ts`) still passes.

---

## Phase 4 (deferred — out of scope for this track)

- Real GitHub App JWT flow (currently we trust a static installation token; rotate via env).
- Outbound mission lifecycle hookup: when the run engine completes a mission, a worker should call `commentOnIssue` + `openPullRequest`. This needs the mission-runs ↔ adapter wiring track to land first.
- PR-event webhooks (`pull_request.closed` flips the mission to `succeeded` once merged).
