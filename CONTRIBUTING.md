# Contributing to orcs

Thanks for considering a contribution. orcs is the open-source control plane for AI agent work; we want it to be a serious project that earns trust by behaving like one. This document is the operating manual.

By participating you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Quick links

- [Local development](#local-development)
- [Pull request process](#pull-request-process)
- [Conventional Commits](#conventional-commits)
- [Changesets](#changesets)
- [Testing & TDD policy](#testing--tdd-policy)
- [Adding a new adapter](#adding-a-new-adapter)
- [Reporting bugs](#reporting-bugs)
- [Security](#security)

## Local development

### Prerequisites

- Node.js 22+ (see `.nvmrc`)
- pnpm 9+ (`corepack enable && corepack prepare pnpm@9.15.0 --activate`)
- Docker (for sandbox runtime, integration tests, the `summon` CLI)

### Setup

```bash
git clone https://github.com/orcs-to/orcs-hub.git
cd orcs-hub
pnpm install
pnpm verify
```

`pnpm verify` runs `typecheck`, `lint`, and `test` workspace-wide via Turborepo. It must be green before you open a PR.

### Running the stack

The fastest way is the meta-CLI:

```bash
pnpm --filter @orcs-to/orcs build
node apps/cli/dist/index.js summon --yes
```

To run a single app in dev mode:

```bash
pnpm --filter @orcs-to/api dev
pnpm --filter @orcs-to/web dev   # NEXT_PUBLIC_USE_MOCK_API=1 by default
pnpm --filter @orcs-to/worker dev
```

## Pull request process

1. **Fork & branch.** Branch names follow `feat/<short-name>`, `fix/<short-name>`, `chore/<short-name>`, `docs/<short-name>`.
2. **Write tests first** for anything in the "Required" tier of the [TDD policy](./conductor/workflow.md#tdd-policy).
3. **Make commits Conventional.** See [below](#conventional-commits).
4. **Add a changeset** if you touched a published `@orcs-to/*` package: `pnpm changeset` and follow the prompt.
5. **Run the full check locally:** `pnpm verify && pnpm headers:check`.
6. **Open a PR** using the [pull request template](./.github/PULL_REQUEST_TEMPLATE.md). Fill out every checkbox honestly; "N/A" is fine when it genuinely is.
7. **Wait for review.** Anything touching `packages/core`, `packages/policy`, `packages/db`, `packages/auth`, sacred interfaces, RLS policies, secrets handling, or sandbox isolation requires a maintainer review.

For trivial PRs (typo fixes, comment clarifications, dependency bumps with green CI, test-only additions) self-merge is allowed.

## Conventional Commits

Format: `<type>(<scope>): <description>`

Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `build`, `ci`, `perf`, `style`, `revert`.

Common scopes: `core`, `db`, `policy`, `auth`, `sdk`, `telemetry`, `cli`, `web`, `api`, `worker`, `adapter/mcp`, `adapter/github`, `adapter/claude-code`, `adapter/openrouter`, `adapter/docker`, `adapter/storage-minio`, `adapter/telemetry-otel`, `infra`.

Examples:

```
feat(core): introduce Mission primitive with budget + risk-level
fix(adapter/github): handle 422 on PR re-open
refactor(db): split missions table from mission_runs
docs(product): clarify receipt-first documentation rule
chore: bump drizzle to 0.30
```

Breaking changes: append `!` after the type/scope and add a `BREAKING CHANGE:` footer.

```
feat(core)!: rename Run to MissionRun

BREAKING CHANGE: All AgentAdapter implementations must rename
the `Run` import to `MissionRun`.
```

## Changesets

We use [Changesets](https://github.com/changesets/changesets) to manage versioning across the monorepo. Every PR that modifies a published package must include a changeset.

```bash
pnpm changeset
# select the affected packages
# pick patch / minor / major
# write a one-line summary
```

The generated file lives in `.changeset/<random-name>.md`. Commit it with the rest of your changes.

The following packages are private and do not need changesets: `@orcs-to/web`, `@orcs-to/api`, `@orcs-to/worker`, `@orcs-to/orcs` (the CLI), `@orcs-to/ui`, `@orcs-to/config`.

## Testing & TDD policy

Test runner: **Vitest** (TS-native, fast, jest-compatible API).

The strictness of the TDD policy scales with risk class. The full table lives in [`conductor/workflow.md`](./conductor/workflow.md#tdd-policy):

| Area                                         | Requirement                                  |
|----------------------------------------------|----------------------------------------------|
| `packages/core`, `packages/policy`           | **Required** — write tests first             |
| `packages/db`                                | **Required** — schema + migration + RLS tests|
| `packages/adapters/*`                        | **Required at the contract boundary**        |
| `apps/api` mutating routes                   | Required                                     |
| `apps/worker` workflows                      | Required (Temporal TS test framework)        |
| `apps/web`                                   | Flexible — component tests for non-trivial logic |
| `apps/cli` parsing + side-effect-free logic  | Required                                     |

### Skip flag pattern

Some test suites require external services (Postgres, the live Better Auth flow, the live API). They opt out via env-var skip flags so CI on a fresh checkout is green even without Docker:

```ts
const skipIntegration =
  process.env["ORCS_SKIP_DB_INTEGRATION"] === "1";

describe.skipIf(skipIntegration)("postgres-backed", () => {
  // ...
});
```

The available skip flags are listed in the root [README's configuration table](./README.md#configuration). When you write a new integration suite, follow the same convention: `ORCS_SKIP_<AREA>_INTEGRATION`.

### Running tests

```bash
pnpm test                                  # all packages, all suites
pnpm --filter @orcs-to/core test           # one package
pnpm --filter @orcs-to/db test -- --watch  # watch mode
```

## Adding a new adapter

Every adapter implements one of the [sacred interfaces](./conductor/tech-stack.md#sacred-interfaces) defined in `@orcs-to/core`. The flow is:

1. **Pick the interface.** Are you wrapping an LLM agent (`AgentAdapter`)? A tool surface (`ToolProvider`)? A sandbox runtime (`SandboxProvider`)? Storage? Telemetry? Auth? Billing? Run engine?
2. **Read the contract suite.** Each sacred interface ships with a contract test suite in `packages/core/src/providers/__contracts__/`. Your adapter has to pass the suite verbatim. If the contract is wrong, that's a separate PR against `@orcs-to/core`.
3. **Look at a reference impl.** The closest thing to your interface — `@orcs-to/adapter-docker` for sandboxes, `@orcs-to/adapter-mcp` for tools, `@orcs-to/adapter-claude-code` for agents — is the template.
4. **Scaffold the package.** Copy the structure of an existing adapter under `packages/adapters/<name>/`. Match the existing `package.json`, `tsconfig.json`, `vitest.config.ts`.
5. **Implement.** Keep the public surface to the interface. Use `Result<T, E>` at boundaries; throw only for programmer errors. Plumb `AbortSignal` through every method that performs work.
6. **Test against the contract suite.** Mock the third party at the network boundary (msw / undici mock-agent / nock — we are not opinionated, but the contract suite is). At least one integration test that hits the real third-party should exist behind a `ORCS_SKIP_<NAME>_INTEGRATION=1` flag.
7. **Add a changeset.** Patch bump if the public surface didn't change; minor bump if it did.
8. **Open a PR.** Adapter PRs always require maintainer review.

## Reporting bugs

Use the [bug template](./.github/ISSUE_TEMPLATE/bug.md). The reproduction steps and the relevant slice of the **mission receipt** are the two things we need most.

For feature requests use the [feature template](./.github/ISSUE_TEMPLATE/feature.md). For new-adapter proposals use the [adapter template](./.github/ISSUE_TEMPLATE/adapter.md) — adapters are first-class extension points and we'd rather discuss the contract upfront than have it diverge in PR review.

## Security

Do not open a public issue for security reports. See [SECURITY.md](./SECURITY.md) for the disclosure process.
