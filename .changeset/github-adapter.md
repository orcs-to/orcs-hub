---
"@orcs-to/adapter-github": minor
"@orcs-to/db": patch
---

Ship `@orcs-to/adapter-github` — the GitHub edge of the v0.1 mission lifecycle.

`@orcs-to/adapter-github` (initial public release)
- `GitHubAdapter` class wrapping a pre-authenticated `Octokit` (21.x) with `commentOnIssue`, `openPullRequest`, `setIssueLabel`. Each method returns `Result<value, GitHubAdapterFailure>` so callers handle network/authz failures explicitly. AbortSignal piped into every call.
- `mapIssueToMission(input)` — pure, deterministic mapping from a GitHub `issues.opened`/`issues.labeled` event into the rows orcs persists. Default budget, `medium` risk, `manual / any-org-member` approval policy, `ready` status. Configurable dispatch label (defaults to `orcs:dispatch`).
- `verifyWebhookSignature({ secret, payload, signature })` — async wrapper around `@octokit/webhooks-methods` `verify`, returning `Result<true, VerifySignatureFailure>`. Distinguishes missing-header from invalid-signature for the route's logs (the on-the-wire response is intentionally indistinguishable to avoid an oracle).
- `createGitHubAdapter({ token })` factory for production wiring; the `GitHubAdapter` constructor still accepts an injected `OctokitLike` double for tests.

`@orcs-to/db`
- New `mission_github_links` side-table (`org_id`, `mission_id` PK + FK cascade, `owner`, `repo`, `issue_number`, `pr_number` nullable, timestamps; unique `(org_id, owner, repo, issue_number)` blocks duplicate dispatches).
- RLS posture: `tenant_isolation` policy on `mission_github_links` keyed off `org_id`, identical to every other tenant-scoped table.
- New Drizzle migration `0002_greedy_earthquake.sql`.
