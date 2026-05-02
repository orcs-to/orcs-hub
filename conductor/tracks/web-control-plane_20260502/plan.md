# Implementation Plan: Web Control Plane v0

**Track ID:** web-control-plane_20260502
**Spec:** [spec.md](./spec.md)
**Created:** 2026-05-03
**Status:** [~] In Progress

## Overview

Three phases. Phase 1 sets up Tailwind, the UI primitives, and the
mock API client + fixtures. Phase 2 ships the five views. Phase 3
wires vitest, writes one test per view, and runs the workspace verify.

---

## Phase 1: Scaffold (Tailwind + primitives + mock API)

### Tasks

- [x] Task 1.1: Add devDeps to `apps/web/package.json` — `tailwindcss`,
      `postcss`, `autoprefixer`, `clsx`, `tailwind-merge`, `lucide-react`,
      `vitest`, `@testing-library/react`, `@testing-library/jest-dom`,
      `@testing-library/dom`, `jsdom`, `@vitejs/plugin-react`.
- [x] Task 1.2: Author `tailwind.config.ts`, `postcss.config.mjs`,
      `app/globals.css` (Tailwind directives + minimal custom layer).
- [x] Task 1.3: Author `lib/cn.ts` (clsx + tailwind-merge helper).
- [x] Task 1.4: Author `components/ui/{button,input,card,badge,table,tabs,textarea}.tsx`.
- [x] Task 1.5: Author `lib/strings.ts` (single string registry).
- [x] Task 1.6: Author `lib/api.ts` — `ApiClient` interface,
      `MockApiClient` and `FetchApiClient` (stub) implementations,
      `apiClient()` factory.
- [x] Task 1.7: Author `lib/fixtures.ts` — three sample missions
      covering running/checkpointed/succeeded/failed states, one
      receipt, two clans, three orcs.

### Verification

- [x] `pnpm install` succeeds.
- [x] `pnpm --filter @orcs-to/web typecheck` green.

---

## Phase 2: Views

### Tasks

- [x] Task 2.1: Replace `app/page.tsx` with the Command view: counters
      header + textarea form (client island) that calls
      `apiClient().createMission(...)` and `router.push(/missions/:id)`.
- [x] Task 2.2: Add `app/missions/page.tsx` — Missions queue with
      filter chips (client island) and a table of missions.
- [x] Task 2.3: Add `app/missions/[id]/page.tsx` — Mission detail with
      Objective / Constraints, Assigned Orc, Live timeline, Approvals
      (client island for approve/reject), Receipt panel.
- [x] Task 2.4: Add `app/clans/page.tsx` — Read-only org chart panel.
- [x] Task 2.5: Add `app/receipts/page.tsx` — Searchable receipts list
      with full receipt detail panel (client island for search).
- [x] Task 2.6: Update `app/layout.tsx` to import `globals.css` and
      render a small top-nav linking the five views.

### Verification

- [x] `pnpm --filter @orcs-to/web build` succeeds.

---

## Phase 3: Tests + verify

### Tasks

- [x] Task 3.1: Author `vitest.config.ts` (jsdom env, css disabled).
- [x] Task 3.2: Author `__tests__/setup.ts` registering jest-dom
      matchers.
- [x] Task 3.3: Author one test file per view in `__tests__/`:
      command, missions-queue, mission-detail, clans, receipts.
- [x] Task 3.4: Add `.changeset/web-control-plane.md` (private package
      patch entry, ignored by Changesets).
- [x] Task 3.5: Run `pnpm --filter @orcs-to/web test`,
      `pnpm --filter @orcs-to/web build`, then `pnpm verify`.

### Verification

- [x] All view tests pass.
- [x] `pnpm verify` green.
- [x] Wave-1 e2e smoke (`pnpm --filter @orcs-to/worker test`) still passes.
