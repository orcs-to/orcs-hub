# Specification: Web Control Plane v0

**Track ID:** web-control-plane_20260502
**Type:** Feature
**Created:** 2026-05-03
**Status:** Active

## Summary

Ship the v0 control-plane UI in `apps/web`. Five views — Command,
Missions queue, Mission detail, Orgs/Clans, Receipts — backed by a
swappable API client. Defaults to a `MockApiClient` so the UI runs
standalone; a `FetchApiClient` is stubbed for future integration with
the real `apps/api` HTTP surface.

The UI is air-traffic-control: a small, terse surface that shows what
must be decided and hides the trace. Vocabulary discipline is strict
— we say Mission/Orc/Clan/Skill/Tool/Sandbox/Checkpoint/Receipt, never
agent/task/team/ticket.

## Context

`apps/web` is currently a placeholder Next.js 15 app: one root layout
and a `Page()` printing the tagline. The API track shipped real routes
(`/missions`, `/missions/:id/start`, `/checkpoints/:id/approve`,
`/missions/:id/receipt`, etc.) and the worker track shipped the
Temporal `RunEngine`. This track does **not** wire the UI to the real
API — that is a future track. It builds the UI shell, the view
hierarchy, the component vocabulary, and the typed mock client so
designers and operators can feel the air-traffic-control posture
without booting Docker / Postgres / Temporal.

The five views match the product UI direction (`product.md` §UI):

1. **Command** (`/`) — single textarea: "what do you want done?"
2. **Missions queue** (`/missions`) — table + filter chips
3. **Mission detail** (`/missions/[id]`) — stacked panes
4. **Orgs / Clans** (`/clans`) — read-only org chart
5. **Receipts** (`/receipts`) — searchable list of completed missions

All public type imports come from `@orcs-to/core` so the mock fixtures
and the future `FetchApiClient` produce identical shapes.

## User Story

- **As an operator**, I land on `/`, type "fix the flaky checkout
  test", hit submit, and land on `/missions/[id]` showing my new
  mission in `draft` status.
- **As an operator**, I scan `/missions` and filter by "needs
  approval" to see only checkpointed missions.
- **As a reviewer**, I open a checkpointed mission and click
  Approve/Reject on a pending checkpoint without scrolling through
  the agent's stream.
- **As an auditor**, I open `/receipts`, search by title, and read
  the plan + actions + costs + approvals + final answer for any
  completed mission.
- **As a designer / new contributor**, I run `pnpm --filter @orcs-to/web dev`
  with no env vars and the UI works against deterministic fixtures.

## Out of Scope

- Real API wiring (HTTP fetch, auth, error retry, optimistic updates).
- Live event streaming (`RunEngineEvent` is rendered from a static
  fixture; SSE / websocket subscription is a future track).
- Authentication (`GET /me` is mocked; no Better Auth integration in
  the browser yet).
- Theming, dark-mode toggle, animations, accessibility audit.
- shadcn/ui CLI integration. We hand-author the small set of
  primitives we need (Button, Input, Card, Badge, Table, Tabs).
- Real org-chart layout (clan view is a static panel list).

## Design Decisions

- **Server Components by default.** Client Components (`"use client"`)
  only where interactivity is required: the Command view's submit
  form, the Missions queue's filter chips, the Mission detail's
  approve/reject buttons.
- **`MockApiClient` is the source of truth for v0.** Both client and
  server code read from the same `apiClient()` factory. Deterministic
  fixtures live in `lib/fixtures.ts` and cover at least one mission
  per non-trivial status (running, checkpointed, succeeded, failed).
- **Tailwind only, no design system.** `cn()` (clsx + tailwind-merge)
  for variant composition. Components in `components/ui/` are <100
  lines each.
- **No new vocabulary.** The string registry (`lib/strings.ts`) is the
  single source of UI copy so future i18n is mechanical.

## Acceptance Criteria

- `pnpm --filter @orcs-to/web build` succeeds cleanly.
- `pnpm --filter @orcs-to/web test` runs the view tests; at least one
  assertion per view passes.
- `pnpm verify` is green workspace-wide.
- `pnpm --filter @orcs-to/worker test` (the wave-1 e2e smoke) is
  unaffected.
- Five routes render: `/`, `/missions`, `/missions/[id]`, `/clans`,
  `/receipts`. Each is a Server Component shell with explicit
  client islands where needed.
- No use of "agent", "task", "team", "ticket" in user-facing copy.
- Default to `MockApiClient` when `NEXT_PUBLIC_USE_MOCK_API !== "0"`
  and `NEXT_PUBLIC_API_URL` is unset.
