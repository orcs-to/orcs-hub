---
"@orcs-to/worker": patch
---

Close the outbound side of the GitHub mission loop.

`@orcs-to/worker`
- New activity `closeGithubLoop({ missionRunId, missionId, orgId, receiptId })` in `apps/worker/src/close-github-loop.ts`. Looks up the originating GitHub issue via `mission_github_links` (under `withTenant(orgId)`), reads the mission title + receipt summary, then calls `GitHubAdapter.openPullRequest` → `commentOnIssue` → `setIssueLabel` to open a PR back at the originating repo, post a receipt-link comment, and swap the `orcs:dispatch` label for `orcs:done`.
- PR is opened as draft when `receipt.risks.length > 0`; head branch is the v0 placeholder `orcs/mission-<missionId>` (sandbox→remote git push is a follow-up track).
- Activity returns `{ skipped: true, reason: "no-link" | "no-adapter" }` when the mission did not originate from GitHub or no `GitHubAdapter` is wired into `ActivityDeps` — non-GitHub-originated missions get a no-op pass.
- Wired into `missionWorkflow` immediately after `produceReceipt`, in its own `proxyActivities` block (30s timeout, no retries). The call is wrapped in try/catch and logged — a GitHub outage MUST NOT fail an otherwise-successful mission.
- `ActivityDeps` gains an optional `github?: GitHubAdapter` field; `createActivities` registers the new activity on the existing return object without restructuring other entries.
- `@orcs-to/adapter-github` added as a workspace dependency.
