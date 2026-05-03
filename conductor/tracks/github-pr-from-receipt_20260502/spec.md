# Specification: GitHub PR From Receipt (Outbound Loop)

**Track ID:** github-pr-from-receipt_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Close the outbound side of the v0.1 killer loop "GitHub issue → Mission → Sandbox work → Approval → PR back to GitHub → Receipt". When a `missionWorkflow` finishes producing its `Receipt`, the worker now:

1. Looks up the originating GitHub issue via `mission_github_links`.
2. Opens a Pull Request back at the originating repo.
3. Comments on the issue with a link to the receipt and the PR number.
4. Swaps the `orcs:dispatch` label for `orcs:done`.

Wave 2 inbound (issue → mission) was shipped by `github-adapter_20260502`. This track is its outbound counterpart.

## Context

The `GitHubAdapter` (under `packages/adapters/github`) already exposes `commentOnIssue`, `openPullRequest`, `setIssueLabel`. The `mission_github_links` side-table already exists with the link to the originating issue. What's missing is a worker activity that wires those primitives to the workflow's `produceReceipt` step.

The actual git-push from the sandbox to the user's GitHub remote is **out of scope** for this track. The sandbox in v0 does not push to a remote — the diff exists only in the receipt + sandbox snapshot. Pragmatic v0: open the PR with a placeholder branch name (`orcs/mission-<missionId>`) and a body explaining the diff is captured in the linked receipt. Real git push from sandbox is a follow-up track.

Stay-in-lane: this track owns `apps/worker/src/close-github-loop.ts`, adds one entry to `createActivities` in `apps/worker/src/activities.ts`, and adds one call site in `apps/worker/src/workflows.ts` after `produceReceipt`. It does not touch `defaultProviders()` (team-openrouter) or `apps/api` (team-listing).

## User Story

- **As an engineering team using orcs**, I want a mission that originated from a GitHub issue to automatically open a PR and update the issue when it completes, so the loop closes without leaving GitHub.
- **As a maintainer**, I want PR creation to be best-effort — a transient GitHub outage must not fail an otherwise-successful mission.
- **As an orcs operator**, I want missions that did not originate from GitHub (e.g. CLI-summoned) to skip this step silently, with no error.

## Acceptance Criteria

- [ ] New activity `closeGithubLoop({ missionRunId, receiptId })` lives in `apps/worker/src/close-github-loop.ts`. Pure function over `ActivityDeps & { github: GitHubAdapter }`.
- [ ] When no `mission_github_links` row exists for the mission, returns `{ skipped: true }` without calling Octokit.
- [ ] When a link exists, calls `openPullRequest`, `commentOnIssue`, `setIssueLabel` in that order. Failures of any single GitHub call are logged and swallowed — the activity returns whatever it managed to do (`{ skipped: false, prNumber?, commentId? }`).
- [ ] PR title is sourced from the mission title (looked up from the `missions` table). Body includes plan + final answer + total cost + a note that the diff is captured in the linked receipt.
- [ ] PR head branch is the placeholder `orcs/mission-<missionId>` (documented as a v0 stub; real git push is a follow-up).
- [ ] PR is opened as draft when `receipt.risks.length > 0`.
- [ ] Issue comment links to the receipt id and the PR number.
- [ ] Label transition adds `orcs:done` and removes `orcs:dispatch`.
- [ ] Wired into `missionWorkflow` immediately after `produceReceipt`. The call uses a separate `proxyActivities` block with retry max 1 and a 30-second timeout. A failure of `closeGithubLoop` does NOT fail the workflow — it is wrapped in try/catch and logged.
- [ ] `closeGithubLoop` is registered in `createActivities` (additive change to its return object only).
- [ ] `apps/worker/package.json` adds `@orcs-to/adapter-github` as a workspace dependency.
- [ ] Unit test for the activity: stub `GitHubAdapter`, fake DB, fake `SandboxProvider`. Asserts call sequence, draft flag, label transition, and the skip path.
- [ ] `pnpm verify` green workspace-wide.
- [ ] Wave-1 e2e smoke (`mission-lifecycle-e2e.test.ts`) still passes.

## Dependencies

- `github-adapter_20260502` (closed) — `GitHubAdapter` + `mission_github_links` table.
- `temporal-worker_20260502` (closed) — `missionWorkflow`, `createActivities`, `produceReceipt`.

## Out of Scope

- Real git push from the sandbox to a GitHub remote. The `head` branch passed to `openPullRequest` is a placeholder; opening a PR for a non-existent branch will be reported by GitHub but does not crash the workflow.
- Status checks via `commits/check-runs` — v0 status surfaces remain labels + comments.
- Mission ↔ PR correlation persistence (updating `mission_github_links.pr_number`). The current track returns the PR number from the activity but does not write it back; the follow-up `mission-github-links-pr-update` track handles persistence under the same `withTenant` envelope.
- Closing the issue when the PR merges — that requires a webhook on `pull_request.closed`, which is its own track.
