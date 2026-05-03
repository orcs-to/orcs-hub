# Implementation Plan: GitHub PR From Receipt

**Track ID:** github-pr-from-receipt_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-02
**Status:** [ ] In progress

## Overview

Three short phases. Phase 1 scaffolds the activity file with its types + a thin skeleton plus the wiring into `createActivities`. Phase 2 implements the body (link lookup → mission lookup → adapter calls) and lands the unit test. Phase 3 wires the new activity into `missionWorkflow` after `produceReceipt` (best-effort) and adds the changeset.

Per `code_styleguides/typescript.md`: named exports, kebab-case files, `.js` extensions, branded IDs at trust boundaries, Result types for expected failures, AbortSignal plumbing where the underlying call accepts one. Per `workflow.md` adapter rule: contract-style tests against a mocked `GitHubAdapter`.

---

## Phase 1: Scaffold Activity + Wiring

### Tasks

- [ ] Task 1.1: Add `apps/worker/src/close-github-loop.ts` with the public `closeGithubLoop` function signature, deps type, input/output types. Body throws `not-implemented` for now so the wiring compiles.
- [ ] Task 1.2: Extend `ActivityDeps` in `apps/worker/src/activities.ts` with an optional `github?: GitHubAdapter` field. Register `closeGithubLoop` in `createActivities`'s return object only — do not restructure other activities.
- [ ] Task 1.3: Add `@orcs-to/adapter-github: workspace:*` to `apps/worker/package.json`.

### Verification

- [ ] `pnpm --filter @orcs-to/worker typecheck` clean.

---

## Phase 2: Implement Activity + Tests

### Tasks

- [ ] Task 2.1: Implement link lookup via `withTenant(orgId)` against `mission_github_links` keyed by `(orgId, missionId)`. Returns `{ skipped: true }` on no row.
- [ ] Task 2.2: Implement mission lookup (title) and receipt lookup (plan, finalAnswer, costs.totalUsd, risks) inside the same `withTenant` envelope.
- [ ] Task 2.3: Build PR body string from plan + final answer + total cost + diff-captured-in-receipt note. PR title is `mission.title`. Head is `orcs/mission-<missionId>`. Base defaults to `main` (configurable via env later).
- [ ] Task 2.4: Call `openPullRequest`, then `commentOnIssue`, then `setIssueLabel`. Each call is wrapped — failure is logged with structured fields and the next step still runs. Final return reflects what succeeded.
- [ ] Task 2.5: Author `apps/worker/src/close-github-loop.test.ts`. Fake DB with mission + receipt + link rows. Stub `GitHubAdapter`. Cases:
  - happy path → all three calls in correct order, draft=false when risks empty
  - draft=true when risks non-empty
  - `openPullRequest` failure → comment + label still attempted, return `{ skipped: false }` with no `prNumber`
  - skip path → no link row → no Octokit calls

### Verification

- [ ] `pnpm --filter @orcs-to/worker test` green.
- [ ] `pnpm --filter @orcs-to/worker typecheck` clean.

---

## Phase 3: Workflow Wiring + Changeset

### Tasks

- [ ] Task 3.1: Extend `apps/worker/src/workflows.ts` — add `closeGithubLoop` to `proxyActivities` (separate proxy block with `retry.maximumAttempts: 1` + `startToCloseTimeout: "30 seconds"`). Call after `produceReceipt`, wrapped in try/catch that logs but does not rethrow.
- [ ] Task 3.2: Add `.changeset/github-pr-from-receipt.md` patch entry for `@orcs-to/worker`.
- [ ] Task 3.3: Update `metadata.json` and `index.md` for the track.

### Verification

- [ ] `pnpm verify` green workspace-wide.
- [ ] Wave-1 e2e smoke still passes.
