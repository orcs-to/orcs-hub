# Specification: Repo Skeleton + Sacred Interfaces + Core Primitives

**Track ID:** repo-skeleton_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Draft

## Summary

Bootstrap the orcs monorepo (pnpm + Turborepo), define the eight sacred provider interfaces (`RunEngine`, `SandboxProvider`, `AgentAdapter`, `ToolProvider`, `AuthProvider`, `BillingProvider`, `StorageProvider`, `TelemetryProvider`) as typed contracts in `packages/core`, and ship the `Mission` / `MissionRun` / `Receipt` / `Orc` / `Clan` / `Skill` / `Tool` / `Sandbox` / `Checkpoint` domain primitives with Drizzle schema and Row-Level Security in `packages/db`. No implementations, no UI, just the skeleton everything else plugs into.

## Context

orcs is the open-source control plane for agentic work — missions in, receipts out. The architecture (`tech-stack.md`) is built on three planes (control / execution / integration) connected through eight sacred interfaces. OSS and Cloud differ only in which adapters back those interfaces.

This means **every later track depends on the shape of these contracts**. Building adapters, API routes, the worker, or the UI before the contracts stabilize would force a costly rewrite the moment shapes shift. This track exists to lock the shapes in first, with contract tests, so all subsequent work proceeds in parallel against stable boundaries.

## User Story

- **As an orcs maintainer**, I want a typed monorepo skeleton with the sacred provider interfaces and core domain primitives in place, so that every subsequent track (adapters, API, UI, CLI, worker) can be built against stable contracts without coordinating on shape changes.
- **As an orcs contributor**, I want clear interface boundaries and domain types so that I can implement a single adapter or app slice in isolation without reading the whole codebase.

## Acceptance Criteria

- [ ] `pnpm install` works at repo root; `pnpm typecheck`, `pnpm lint`, `pnpm test` all pass with zero warnings on a fresh clone
- [ ] Eight sacred provider interfaces exist in `packages/core/src/providers/` with full TSDoc and at least one no-op reference implementation each (used as the OSS default where applicable)
- [ ] Domain types — `Mission`, `MissionRun`, `Checkpoint`, `Receipt`, `Orc`, `Clan`, `Skill`, `Tool`, `Sandbox` — defined in `packages/core/src/domain/` with branded IDs and discriminated unions for status fields
- [ ] `packages/db` has Drizzle schemas for all core tables (`organizations`, `users`, `memberships`, `missions`, `mission_runs`, `checkpoints`, `approvals`, `receipts`, `agents`, `clans`, `skills`, `tools`, `tool_credentials`, `sandboxes`, `artifacts`, `audit_events`, `usage_events`) with RLS policies authored as SQL files
- [ ] Biome config, strict `tsconfig.base.json`, Vitest config, Changesets, and CI workflow (`ci.yml`) are wired up and green on a fresh clone
- [ ] Contract tests exist for every sacred interface (London-school: a fake conforms to the contract; substitution behaves)

## Dependencies

None. This is the foundational track; everything else depends on it. External prerequisites (Node LTS, pnpm, Docker for future tracks) are environmental, not dependencies.

## Out of Scope

- **No adapter implementations.** Interfaces only; the no-op fakes are for contract tests, not real Claude/Codex/MCP/GitHub integration.
- **No app code.** `apps/web`, `apps/api`, `apps/worker`, `apps/cli` directories may exist as empty scaffolds (so Turborepo recognizes them) but contain no business logic.
- **No Temporal workflows.** `RunEngine` interface defined; Temporal worker bootstrap is a separate track.
- **No auth flows.** `AuthProvider` interface defined; Better Auth wiring is a separate track.
- **No sandbox runtime.** `SandboxProvider` interface defined; Docker/E2B implementations are separate tracks.
- **No mission lifecycle execution.** Domain types model the lifecycle; running it end-to-end is later tracks.
- **No public docs site.** README + `conductor/` are sufficient for v0.

## Technical Notes

- **Branded IDs** — `MissionId`, `OrcId`, `ReceiptId`, etc. via `string & { readonly __brand: ... }` to prevent ID-mixup at compile time.
- **Discriminated unions for status** — `MissionRun` status (`queued | running | checkpointed | succeeded | failed`), `Checkpoint` outcome (`pending | approved | rejected | edited | escalated`); never plain string status fields.
- **Result types at boundaries** — provider methods that can fail expectedly return `Result<T, E>`. Throw only for programmer errors / invariant violations.
- **`AbortSignal` plumbing** — every provider method that performs work accepts an `AbortSignal`. Mission cancellation is real.
- **Zero default exports in packages.** Biome enforces; named exports only. (Default exports allowed in `apps/web/` for Next.js convention.)
- **RLS from day one** — every tenant-scoped table ships with an `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY` SQL file alongside the Drizzle schema; tested in `packages/db`.
- **Contract tests as a shared package** — `packages/core/src/providers/__contracts__/` exports test suites that any concrete implementation can run against itself.
- **No barrel files** (`index.ts` re-exporting everything) inside packages — explicit imports keep the dependency graph honest. The single public entry point per package is allowed.
- **Node version pinned** — `.nvmrc` + `engines.node` in every package.json.

## Definition of Done

A reviewer can clone the repo, run `pnpm install && pnpm verify` (= typecheck + lint + test), see green, and write a new adapter against `AgentAdapter` or query a tenant-scoped table through Drizzle without reading any file outside `packages/core` and `packages/db`.

---

_Generated by Conductor. Review and edit as needed._
