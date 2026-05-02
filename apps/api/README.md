# @orcs-to/api

The orcs control-plane HTTP API. Built on Hono.

## Run locally

```sh
pnpm --filter @orcs-to/api dev
```

Listens on `:3001` by default (`PORT` env var to override). The bare dev server wires `NoopAuthProvider` and **does not** mount the GitHub webhook route — supply credentials in `apps/api/src/index.ts` (or in a CLI-built composition root) to enable it.

## Routes

| Path                | Method | Notes                                                                |
| ------------------- | ------ | -------------------------------------------------------------------- |
| `/health`           | GET    | Liveness probe.                                                      |
| `/me`               | GET    | Returns the resolved session. Requires a valid `Bearer` token.       |
| `/webhooks/github`  | POST   | GitHub App webhook. Signature-verified via HMAC. See below.          |

## GitHub webhook setup

The webhook route is mounted only when `buildApp({ ..., githubWebhook: ... })` receives a `githubWebhook` deps block. The composition root (CLI / OSS Compose) reads:

| Env var                          | Description                                                                |
| -------------------------------- | -------------------------------------------------------------------------- |
| `GITHUB_WEBHOOK_SECRET`          | HMAC shared secret. Must match the value configured on the GitHub App.     |
| `GITHUB_APP_INSTALLATION_TOKEN`  | Pre-issued installation access token used by outbound calls.               |
| `GITHUB_DISPATCH_LABEL`          | Trigger label. Defaults to `orcs:dispatch`.                                |
| `GITHUB_REPO_ORG_MAP`            | JSON map of `"owner/repo": "org_id"`. Unknown repos are silently 404'd.    |
| `GITHUB_WEBHOOK_SYSTEM_USER_ID`  | Seeded webhook system user. Defaults to `usr_github_webhook`.              |

Then point a GitHub App's webhook URL at `https://<your-orcs-host>/webhooks/github`. See [`@orcs-to/adapter-github`'s README](../../packages/adapters/github/README.md) for the full operator runbook.

### Response codes

| Status | When                                                                              |
| ------ | --------------------------------------------------------------------------------- |
| 202    | Mission inserted (issue had the dispatch label, repo configured).                 |
| 200    | Verified `ping` event, or duplicate dispatch (re-label of an already-dispatched issue). |
| 204    | Verified, accepted, but no-op (different action, missing label, unhandled event). |
| 400    | Malformed JSON or missing `repository.full_name`.                                 |
| 401    | Bad signature (or signature header missing).                                      |
| 404    | Repo not in `GITHUB_REPO_ORG_MAP` (we don't leak whether the App is installed).   |
