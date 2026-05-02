# Specification: GitHub Adapter (Inbound Webhook + Outbound Helpers)

**Track ID:** github-adapter_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Ship a `@orcs-to/adapter-github` package and an `apps/api` webhook route that lights up the GitHub edge of the v0.1 killer demo: **GitHub issue → orc → sandbox → PR → tests → human approves → receipt**. Inbound: a GitHub `issues.opened`/`issues.labeled` event with the configurable `orcs:dispatch` label creates an orcs `Mission`. Outbound: helpers `commentOnIssue`, `openPullRequest`, `setIssueLabel` close the loop back to GitHub.

The mission-to-issue link is persisted in a new `mission_github_links` side-table (RLS-scoped under `tenant_isolation`), keeping the canonical `missions` row clean.

## Context

Wave 1 shipped Temporal + Docker + MCP + Better Auth. The mission lifecycle works end-to-end in tests, but no real-world trigger or status feedback exists yet. This track is the GitHub edge of Wave 2 — three other team-tracks land in parallel:

- `team-claude` builds the `@orcs-to/adapter-claude-code` agent adapter.
- `team-api` builds the missions REST surface in `apps/api/src/routes/missions.ts`.
- `team-web` lights up the UI.

Stay-in-lane rule: this track owns `packages/adapters/github/`, `apps/api/src/routes/webhooks-github.ts`, the `mission_github_links` table, and exactly one `app.route(...)` line in `apps/api/src/app.ts`.

## User Story

- **As an engineering team using orcs**, I want labeling a GitHub issue with `orcs:dispatch` to create a Mission automatically, so I can delegate work without leaving GitHub.
- **As an orc**, I want adapter helpers to comment on the originating issue, open a PR, and set status labels, so the mission's progress is visible from GitHub without UI plumbing.
- **As an orcs maintainer**, I want the mission ↔ GitHub link in a dedicated side-table (RLS-scoped), so the canonical Mission row stays clean and per-integration metadata can grow without schema churn on the hot path.

## Acceptance Criteria

- [ ] New package `packages/adapters/github` (`@orcs-to/adapter-github`, minor 0.1.0) exporting `GitHubAdapter` class plus `mapIssueToMission`, `commentOnIssue`, `openPullRequest`, `setIssueLabel`, `verifyWebhookSignature`. Uses `@octokit/rest` 21.x and `@octokit/webhooks` 13.x.
- [ ] New table `mission_github_links` in `@orcs-to/db` schema (orgId, missionId, owner, repo, issueNumber, prNumber nullable, plus standard timestamps), RLS-scoped under `tenant_isolation`. New Drizzle migration committed.
- [ ] `apps/api/src/routes/webhooks-github.ts` route — verifies signature using `@octokit/webhooks`, parses `issues.opened` and `issues.labeled` events, ignores everything else, calls `mapIssueToMission`, inserts the mission and the github-link row inside a single `withTenant` transaction. Returns 202 quickly.
- [ ] Configuration via env: `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_INSTALLATION_TOKEN`, `GITHUB_DISPATCH_LABEL` (defaults to `orcs:dispatch`), and `GITHUB_REPO_ORG_MAP` (JSON map of `"owner/repo": "org_id"`). Documented in the package README and `apps/api` README.
- [ ] Unit tests for `mapIssueToMission` (deterministic input → expected Mission shape), webhook signature verifier (valid + invalid), label filter (only `orcs:dispatch` triggers), and Octokit-backed helpers (mocked).
- [ ] Integration test gated by `GITHUB_INTEGRATION_TEST_TOKEN` that hits a real test repo (skipped by default; logs the skip reason).
- [ ] `pnpm verify` green workspace-wide.
- [ ] Wave-1 e2e smoke test (`mission-lifecycle-e2e.test.ts`) still passes.

## Dependencies

- `repo-skeleton_20260502` (closed) — Mission domain types, `withTenant`, RLS scaffolding.
- `better-auth_20260502` (closed) — sets the `Hono` middleware pattern this route follows (no session required for webhooks; we use HMAC instead, but the wiring style matches).

## Out of Scope

- GitHub App registration UX. Operators install an app manually and feed the credentials via env.
- Multi-repo install management UI; we ship a static `repo→orgId` map in v0.
- Status checks via `commits/check-runs`; v0 surfaces status as labels + comments.
- Pull-request webhook events (review requested, merged). v0 focuses on issue → mission and outbound helpers triggered by mission lifecycle code.
- Linear adapter. Tracked separately.

## Technical Notes

- **`@octokit/rest` 21.x** for REST calls. Octokit v21 is ESM-only; matches the workspace's `"type": "module"` posture. We pass an explicit `Authorization: token <installation-token>` for v0; the GitHub App JWT flow can be layered behind the same `GitHubAdapter` constructor later without API change.
- **`@octokit/webhooks` 13.x** for signature verification (`verify({ secret, signature, payload })`). Chosen over hand-rolled HMAC-SHA256 because the package keeps up with future signing-algorithm changes and the API is one function call. We do *not* use the higher-level `Webhooks` event-emitter here — we want explicit handler control inside Hono.
- **Tenancy / repo→org resolution**: the webhook payload carries `repository.full_name`. We resolve org via the configured `GITHUB_REPO_ORG_MAP` (JSON). Missing entry → 404 (we silently drop unknown repos to avoid leaking installation existence). This is documented in the route's TSDoc.
- **Mission shape**: the spec is hard-coded:
  - `objective` = issue title
  - `context` = issue body (or empty string if null)
  - `definitionOfDone` = `["GitHub issue resolved with a merged PR"]`
  - `riskLevel` = `medium`
  - default budget: `{ maxSpendUsd: 5, maxSandboxSeconds: 1800, maxToolCalls: 100, maxWallClockSeconds: 3600 }` (mirrors the figures in `tech-stack.md` mission-lifecycle docs).
  - `approvalPolicy` = `{ kind: "manual", reviewer: "any-org-member" }`.
  - `assignee` = `null` (assignment lives in the missions API track).
  - `status` = `"ready"` so the run engine can pick it up.
  - `createdBy` / `ownerId` — webhook does not have a real user, so v0 uses a special `usr_github_webhook` system user that the operator seeds at deploy time. The `apps/api` route reads `GITHUB_WEBHOOK_SYSTEM_USER_ID` env var, defaults to `usr_github_webhook`. Documented and noted as a known constraint in the package README.
- **Mission ↔ issue link** lives in `mission_github_links`:
  ```
  org_id text NOT NULL
  mission_id text NOT NULL  -- FK to missions.id, ON DELETE CASCADE
  owner text NOT NULL
  repo text NOT NULL
  issue_number integer NOT NULL
  pr_number integer NULL
  created_at, updated_at timestamps
  PRIMARY KEY (mission_id)  -- one link per mission for v0
  UNIQUE (org_id, owner, repo, issue_number)  -- prevents duplicate dispatches for the same issue
  ```
  RLS: `tenant_isolation` policy keyed off `org_id` (matches every other tenant-scoped table).
- **AbortSignal**: every `GitHubAdapter` method takes an optional `signal` and pipes it to Octokit via `request.signal`. The webhook route does not pass `c.req.raw.signal` into the *write* path because aborting mid-write would orphan the mission row; it returns 202 quickly, then completes the work synchronously inside the request promise. (A worker-driven enqueue is a future track.)
- **Result types**: outbound helpers return `Result<value, GitHubAdapterFailure>` so callers handle authz/network failures explicitly. Inbound `mapIssueToMission` is pure and deterministic, returning `Result<MissionInsert, MapMissionFailure>` (the only expected failure today is `unsupported-event`, which the route consumes before reaching the mapper).
- **No default exports** in the package. Named exports only. Files kebab-case. `.js` extensions on internal imports per the workspace TS config.
- **Tests**: Vitest, co-located. Network-touching tests behind `GITHUB_INTEGRATION_TEST_TOKEN`. Signature-verification tests use the published Octokit example payloads to avoid drift if GitHub changes formats.

## Definition of Done

A reviewer can:
1. Run `pnpm verify` on a fresh clone — green.
2. Read `packages/adapters/github/src/github-adapter.ts` end-to-end (under 500 lines) and follow the inbound + outbound paths without leaving the file.
3. Configure `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_INSTALLATION_TOKEN`, `GITHUB_REPO_ORG_MAP` in `apps/api`, point a GitHub App at `/webhooks/github`, label an issue, and watch a Mission row land in `missions` + a link row in `mission_github_links`.
4. Confirm the wave-1 e2e smoke test still passes.

---

_Generated by Conductor for team-github._
