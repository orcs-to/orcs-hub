# @orcs-to/adapter-github

GitHub integration adapter for orcs. Lights up the GitHub edge of the v0.1 mission lifecycle:

- **Inbound**: GitHub `issues.opened` / `issues.labeled` event with the configurable `orcs:dispatch` label is mapped to a `Mission` row plus a `mission_github_links` side-table row.
- **Outbound**: thin `Octokit`-backed helpers (`commentOnIssue`, `openPullRequest`, `setIssueLabel`) so the run engine can close the loop back to GitHub.

The HTTP surface (`POST /webhooks/github`) lives in `apps/api`; this package owns the adapter logic, signature verification, and the mission-mapping function.

## Install

```sh
pnpm add @orcs-to/adapter-github
```

## Usage

```ts
import {
  GitHubAdapter,
  createGitHubAdapter,
  mapIssueToMission,
  verifyWebhookSignature,
} from "@orcs-to/adapter-github";

// Production wiring — token-authenticated.
const github = createGitHubAdapter({
  token: process.env.GITHUB_APP_INSTALLATION_TOKEN!,
});

// Comment on the originating issue.
const result = await github.commentOnIssue({
  ref: { owner: "acme", repo: "platform", issueNumber: 42 },
  body: "Mission accepted. Tracking under orcs.",
});
```

## Configuration (consumed by `apps/api`)

| Env var                          | Required | Description                                                                |
| -------------------------------- | -------- | -------------------------------------------------------------------------- |
| `GITHUB_WEBHOOK_SECRET`          | Yes      | HMAC shared secret. Must match the value configured on the GitHub App.     |
| `GITHUB_APP_INSTALLATION_TOKEN`  | Yes      | Pre-issued installation access token. Rotate via env reload.               |
| `GITHUB_DISPATCH_LABEL`          | No       | Trigger label. Defaults to `orcs:dispatch`.                                |
| `GITHUB_REPO_ORG_MAP`            | Yes      | JSON map of `"owner/repo": "org_id"`. Repos not in the map are silently 404'd. |
| `GITHUB_WEBHOOK_SYSTEM_USER_ID`  | No       | Seeded webhook system user. Defaults to `usr_github_webhook`.              |

The operator is responsible for seeding the system user before traffic arrives. Webhooks have no human author; the system user owns missions until someone reassigns.

## Webhook setup

1. Create a GitHub App with the **Issues** event subscribed.
2. Set the webhook URL to `https://<your-orcs-host>/webhooks/github`.
3. Set the webhook secret to a strong random string and put it in `GITHUB_WEBHOOK_SECRET`.
4. Install the App on the repos you want to dispatch from.
5. Issue an installation access token, store it in `GITHUB_APP_INSTALLATION_TOKEN`.
6. Add the repo→org mapping to `GITHUB_REPO_ORG_MAP` (e.g. `{"acme/platform": "org_acme"}`).
7. Label any issue with `orcs:dispatch` to dispatch it as a Mission.

## Signature verification

Signature verification is byte-exact. The webhook route in `apps/api` reads the raw request body before any framework-level JSON parsing, then calls `verifyWebhookSignature`. Any re-serialization of the JSON body upstream will break verification.

## Testing

- **Unit tests** (default): `pnpm --filter @orcs-to/adapter-github test`. No network or DB.
- **Integration test**: gated by `GITHUB_INTEGRATION_TEST_TOKEN`. Skipped by default. The harness is intentionally minimal — full e2e fixturing belongs in a separate track.

## Out of scope (this version)

- GitHub App JWT generation (we trust a static installation token; rotate via env).
- `pull_request.*` event handling — v0 is issue → mission only. The mission ↔ PR back-link via `mission_github_links.pr_number` is added when the run engine opens the PR via `openPullRequest`.
- Status checks via `commits/check-runs` — v0 surfaces status as labels + comments.
