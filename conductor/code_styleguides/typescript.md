# TypeScript Style Guide — orcs

This guide is opinionated. The goal is one obvious way to do each common thing, so reviewers can focus on logic, not formatting.

Tooling enforces most of this — **Biome** runs on every commit and in CI. Anything Biome can flag, Biome flags. This document explains the **why** and covers things tools cannot.

## Tooling Baseline

- **Biome** for lint + format + import organization
- **TypeScript strict mode** + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`
- **Vitest** for tests
- **pnpm** for package management
- **Turborepo** for monorepo task orchestration

Run `pnpm lint && pnpm typecheck && pnpm test` before opening a PR.

## File Organization

- Files under **500 lines**. If you cross 500, split by concern.
- One default export per file is **forbidden** in `packages/*` (named exports only — better tree-shaking, better refactors). Default exports are allowed in `apps/web/` for Next.js convention (`page.tsx`, `layout.tsx`).
- Test files live next to source: `mission.ts` → `mission.test.ts`.
- Types-only files use `.types.ts` suffix when they are pure type declarations.

## Naming

| Kind | Convention | Example |
|------|------------|---------|
| Files | `kebab-case` | `mission-run.ts` |
| React components | `PascalCase` (file matches component) | `MissionDetail.tsx` |
| Type aliases | `PascalCase` | `type Mission = ...` |
| Interfaces | `PascalCase`, no `I` prefix | `interface SandboxProvider` |
| Functions | `camelCase`, verb-led | `createMission`, `assignOrc` |
| Variables | `camelCase` | `const activeMissions` |
| Constants (true compile-time) | `SCREAMING_SNAKE_CASE` | `const MAX_BUDGET_USD = 100` |
| Enum-like unions | `PascalCase` keys | `type RiskLevel = "low" \| "medium" \| "high" \| "critical"` |
| Boolean variables | `is-/has-/can-/should-` prefix | `isApproved`, `hasArtifacts` |

Do not abbreviate domain terms. `mission` not `msn`. `receipt` not `rcpt`. Vocabulary discipline is product-level — see `product-guidelines.md`.

## Types

**Prefer `type` over `interface`** for data shapes. Use `interface` for the sacred contracts (`SandboxProvider`, `AgentAdapter`, etc.) where extension semantics matter.

**No `any`.** If you genuinely need an escape hatch, use `unknown` and narrow. Document the narrow with a comment if non-obvious.

**No `as` casts** outside of:
- `as const` (always allowed and encouraged)
- Test fixtures
- Narrowing after a `unknown`-returning runtime parser (Zod, MCP message decoder)

**Discriminated unions** for state machines:

```ts
type MissionRun =
  | { status: "queued"; missionId: string }
  | { status: "running"; missionId: string; sandboxId: string; startedAt: Date }
  | { status: "checkpointed"; missionId: string; checkpointId: string }
  | { status: "succeeded"; missionId: string; receiptId: string }
  | { status: "failed"; missionId: string; error: ErrorReport };
```

**Branded types** for IDs to prevent mix-ups:

```ts
type MissionId = string & { readonly __brand: "MissionId" };
type OrcId = string & { readonly __brand: "OrcId" };
```

## Imports

Biome organizes imports automatically. Order:

1. Node built-ins (`node:fs`, `node:path`)
2. External packages (`hono`, `drizzle-orm`)
3. Internal packages (`@orcs/core`, `@orcs/db`)
4. Relative (`./mission`, `../policy`)

**Use `import type`** for type-only imports — required by `verbatimModuleSyntax`:

```ts
import type { Mission } from "@orcs/core";
import { createMission } from "@orcs/core";
```

## Functions

- Prefer **named function declarations** for module-level functions; arrow functions for callbacks and methods.
- Pure functions where possible. Side effects belong in adapters and the worker.
- Single argument or an options object — no positional booleans, no positional > 2 args.

```ts
// ✗
function assignOrc(missionId: string, orcId: string, autoStart: boolean) { ... }

// ✓
function assignOrc(input: { missionId: MissionId; orcId: OrcId; autoStart: boolean }) { ... }
```

- Return types are **required** on exported functions in packages (Biome enforces). Inferred return types are fine for internal helpers.

## Errors

- Throw `Error` subclasses with stable `name`s. No string throws. No throwing non-Error.
- Domain errors live in `packages/core/errors.ts`:

```ts
export class MissionNotFoundError extends Error {
  override readonly name = "MissionNotFoundError";
  constructor(public missionId: MissionId) {
    super(`Mission not found: ${missionId}`);
  }
}
```

- For expected failures (validation, authz, "not yet"), prefer **Result types** at API boundaries:

```ts
type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
```

Throwing is for unexpected/programmer errors. Returning Results is for business outcomes the caller must handle.

## Async

- `async`/`await` — no raw `.then()` chains in product code.
- Always handle promise rejections. `void` only for fire-and-forget where you've documented why losing the error is acceptable (rare; usually wrong).
- Use `AbortSignal` for cancellable operations. Mission runs are long-lived — every adapter call accepts an `AbortSignal`.

## Comments

Default to **no comments**. Code + names + types should explain themselves.

Write a comment only when:
- A non-obvious invariant must be preserved (`// Mutated by Temporal worker; do not access from API process`)
- A workaround for an upstream bug (link the issue)
- A `// TODO(ethan): remove once X` with an owner and condition
- Adapter quirks that explain why a non-canonical pattern exists

Never:
- Restate what the code does (`// increment counter`)
- Reference current task / fix / PR (`// fix for issue #42`) — that's PR description territory
- Multi-paragraph docstrings on internal functions

## Logging

Use **structured logging** (pino) with stable field names. No `console.log` outside of CLI user-facing output.

```ts
log.info({ missionId, orcId, sandboxId }, "mission.dispatched");
log.error({ missionId, err }, "mission.failed");
```

Event names match the telemetry events in `tech-stack.md` (`mission.created`, `checkpoint.created`, etc.). Log lines and OTel spans share names — one mental model, two transports.

## Tests

- **Vitest**, one `describe` per file, nested `describe`s for sub-cases.
- Test names read as sentences: `it("rejects mission when budget exceeds org limit", ...)`.
- **London-school mocks** for adapter contract tests: mock collaborators, assert on interactions.
- **No snapshot tests** for non-trivial structures — they encode no intent and rot silently.
- Fixtures live in `__fixtures__/` co-located with tests. Builders for domain objects:

```ts
function aMission(overrides?: Partial<Mission>): Mission {
  return { id: "msn_test", title: "test", riskLevel: "low", ...overrides };
}
```

## React / Next.js Specific

- **Server Components by default** in `apps/web/`. Client Components (`"use client"`) only when needed (interactivity, browser APIs, state hooks).
- One component per file in `apps/web/`. Co-locate the component with its types.
- Props as a single `Props` type, not destructured-with-types-inline:

```ts
// ✓
type Props = { mission: Mission; onApprove: () => void };
export function MissionDetail({ mission, onApprove }: Props) { ... }
```

- Use **shadcn/ui** primitives. Do not reinvent button/dialog/input.
- Tailwind classes via `cn()` helper for conditional composition. No `style={{}}` except for dynamic computed values.
- No custom hooks unless a piece of logic is reused **3+ times** (rule of three). Premature hooks fragment the codebase.

## Database / Drizzle

- Schema in `packages/db/schema/*.ts`, one file per aggregate.
- Migrations are generated, not hand-written: `pnpm db:generate`.
- Every tenant-scoped table includes `orgId`, `createdBy`, `createdAt`, `updatedAt`.
- RLS policies live next to schema in `packages/db/policies/*.sql`.
- Query helpers in `packages/db/queries/*.ts`. **Never query Drizzle directly from `apps/api` route handlers** — go through query helpers so RLS context can be enforced uniformly.

## What Biome Won't Catch (Reviewer Checklist)

- **Vocabulary drift** (using "agent" instead of "orc" in user-facing strings)
- **Sacred interface changes** without a major version bump
- **New `usage_events` not actually emitted** — billing silently breaks
- **Missing `AbortSignal` plumbing** in long-running operations
- **Authz check skipped** in a new API route
- **RLS policy missing** for a new tenant-scoped table
- **Mission lifecycle event not emitted** — receipt incomplete
