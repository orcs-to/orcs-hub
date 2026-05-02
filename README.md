# orcs

> Missions in. Receipts out.

orcs is the open-source control plane for AI agents. Delegate missions to agents, run them safely in sandboxes, approve risky steps, keep receipts for every piece of work.

This repository is the orcs monorepo. See [`conductor/`](./conductor/) for product, architecture, and workflow documentation.

## Status

Early development. Building toward v0.1 — the killer demo: GitHub issue → orc → sandbox → PR → tests → human approval → receipt.

## Requirements

- Node.js 22+ (see `.nvmrc`)
- pnpm 9+ (`corepack enable && corepack prepare pnpm@9.15.0 --activate`)
- Docker (for sandbox runtime, later phases)

## Quickstart

```bash
pnpm install
pnpm verify   # typecheck + lint + test
```

## Repository Layout

```
orcs-hub/
  apps/
    web/          # Next.js control plane UI
    api/          # Hono API
    worker/       # Temporal worker — see apps/worker/README.md for dev server + run instructions
    cli/          # npx @orcs-to/orcs

  packages/
    core/         # Mission, Orc, Receipt primitives + sacred provider interfaces
    db/           # Drizzle schema + RLS policies
    sdk/          # public TypeScript SDK
    auth/         # auth abstraction
    policy/       # approvals, permissions, budgets
    telemetry/    # OpenTelemetry helpers
    ui/           # shared UI components
    config/       # shared env/config
    adapters/     # MCP, GitHub, Codex, Claude Agent, etc.

  conductor/      # product / tech / workflow / tracks
  infra/          # docker-compose, k8s manifests
```

## Documentation

- [Product](./conductor/product.md) — what orcs is, who it's for, primitives, positioning
- [Tech Stack](./conductor/tech-stack.md) — three planes, sacred interfaces, repo layout
- [Workflow](./conductor/workflow.md) — TDD, commits, review, verification checkpoints
- [Style Guide](./conductor/code_styleguides/typescript.md)

## License

[Apache-2.0](./LICENSE)
