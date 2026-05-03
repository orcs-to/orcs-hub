# Specification: Docs & Trust Signals for Public Launch

**Track ID:** docs-and-trust-signals_20260503
**Type:** Chore (docs)
**Created:** 2026-05-03
**Status:** Active

## Summary

orcs is going public. The current state of the repo reads as "early prototype": a barebones `README.md`, no `CONTRIBUTING.md` / `SECURITY.md` / `CODE_OF_CONDUCT.md` / `GOVERNANCE.md`, source files lack license headers, and per-package READMEs are missing for every published `@orcs-to/*` package. This track makes the repo look — and behave — like a serious open-source project from the moment a stranger lands on it.

## Context

Apache-2.0 is already chosen and the `LICENSE` file is in place. The architecture (three planes, sacred interfaces) is stable. The product positioning, primitives, and voice are documented in `conductor/product.md` and `conductor/product-guidelines.md`. We are not inventing anything new here — we are surfacing what already exists in a way that survives first contact with HN, GitHub trending, and external contributors.

OWASP LLM Top 10 and the OWASP Agent Cheat Sheet risks (prompt injection, tool abuse, excessive agency, memory poisoning, identity/privilege abuse) are already first-class concerns in the architecture. The `SECURITY.md` for this track names them explicitly and points at the architectural decisions that mitigate them, so a security-minded reviewer doesn't have to dig through `conductor/` to find them.

## User Story

- **As a first-time visitor**, I want a polished `README.md` that tells me what orcs is, why it exists, and how to run it in under 60 seconds.
- **As a potential contributor**, I want clear `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `GOVERNANCE.md`, issue templates, and a PR template so I know how to participate without reading the whole repo.
- **As a security researcher**, I want a `SECURITY.md` with a real disclosure path and an honest acknowledgment of agentic-AI-specific risk classes.
- **As a downstream consumer**, I want every published `@orcs-to/*` package to have its own `README.md` with install + usage so I can evaluate it from npm.
- **As a maintainer**, I want license headers on every TypeScript source file, enforced by CI, so we never ship a file with ambiguous provenance.

## Acceptance Criteria

- [ ] Root `README.md` rewritten: hero + tagline + badges, elevator pitch from `product.md`, quickstart (`npx @orcs-to/orcs summon --yes`), features grouped by plane, three-planes diagram, sacred interfaces table, env-var/config table, adapters list, monorepo layout, contributing/security/license sections.
- [ ] `CONTRIBUTING.md` at repo root: PR process (Conventional Commits, Changesets), local dev (pnpm + Docker), how to add an adapter (sacred interface + contract suite + reference impl), how to run tests + skip-flag pattern.
- [ ] `SECURITY.md` at repo root: disclosure address, supported versions, OWASP LLM/Agent risk acknowledgments, links to mitigating architecture decisions.
- [ ] `CODE_OF_CONDUCT.md` at repo root: Contributor Covenant 2.1, verbatim, with maintainer contact.
- [ ] `GOVERNANCE.md` at repo root: maintainer model, decision-making, ADR/track location pointer (`conductor/`).
- [ ] `.github/ISSUE_TEMPLATE/{bug.md,feature.md,adapter.md}` issue templates with structured frontmatter.
- [ ] `.github/PULL_REQUEST_TEMPLATE.md`: PR checklist (changeset, tests, docs, conventional-commits, sacred-interface impact).
- [ ] `.github/dependabot.yml`: weekly bumps for npm + GitHub Actions.
- [ ] `scripts/add-license-headers.mjs` and `scripts/check-license-headers.mjs`: idempotent, ignore generated dirs (`dist`, `node_modules`, `.next`, `.turbo`).
- [ ] `pnpm headers:fix` and `pnpm headers:check` scripts wired into root `package.json`.
- [ ] License headers (`SPDX-License-Identifier: Apache-2.0` + `Copyright orcs contributors`) prepended to every `.ts` / `.tsx` source file in `packages/**` and `apps/**`.
- [ ] Per-package `README.md` (30-50 lines) for every published package: `@orcs-to/core`, `@orcs-to/db`, `@orcs-to/sdk`, `@orcs-to/auth`, `@orcs-to/policy`, `@orcs-to/telemetry`, and every `@orcs-to/adapter-*`.
- [ ] `.changeset/docs-and-trust-signals.md` with patch entries for any package whose `README.md` was added (npm publishes the README as part of the package, so adding one is a publishable surface change).
- [ ] `pnpm verify` (typecheck + lint + test) green workspace-wide.
- [ ] `pnpm headers:check` green.

## Dependencies

- `repo-skeleton_20260502` (closed) — defines monorepo layout, sacred interfaces, primitives that the README and per-package READMEs document.

## Out of Scope

- **No source-code logic changes.** Only license-header comments are prepended to existing TS files. Logic is untouched.
- **No CI workflow changes.** `.github/workflows/` is owned by `team-release` (parallel track).
- **No `package.json` metadata fields beyond `headers:check` / `headers:fix` scripts.** Package metadata (`repository`, `homepage`, `bugs`, `keywords`) is owned by `team-release`.
- **No `LICENSE` file edits.** Apache-2.0 is already in place.
- **No public docs site.** README + `conductor/` + per-package READMEs are sufficient for v0.
- **No marketing site copy.** Voice rules from `conductor/product-guidelines.md` apply but the README is the only marketing surface in scope.

## Technical Notes

- **License-header script is idempotent.** It detects an existing `SPDX-License-Identifier:` line in the first 5 lines of a file and skips. The `check` mode exits non-zero with a list of offenders.
- **Walk strategy.** The script walks `packages/**` and `apps/**` for `*.ts` and `*.tsx`, skipping `node_modules`, `dist`, `.next`, `.turbo`, `coverage`, and any path containing `__generated__`. Drizzle migration files (`*.sql`) are not in scope.
- **`apps/web` Next.js convention.** Header is applied; Next.js doesn't care about leading line comments.
- **Per-package READMEs.** 30-50 lines, tight: one-paragraph description, `pnpm add` line, 1-2 minimal usage snippets, list of interfaces it implements (link to `@orcs-to/core`), license footer. No marketing.
- **Voice.** Concise, direct, infrastructure-native. Stripe/Linear/Temporal docs as the reference. No emoji in product copy.
- **Conflict surface.** `team-release` will edit root `package.json` (metadata fields, possibly version). `team-demo` will edit `apps/cli` source (license headers will land on those files; logic untouched). The coordinator resolves merge conflicts; this track restricts itself to the deliverables listed.

## Definition of Done

A first-time visitor can land on the GitHub repo, read the README, run `npx @orcs-to/orcs summon --yes`, and have a working stack. A contributor can read `CONTRIBUTING.md` and open a well-formed PR with a changeset on the first try. A security researcher can find the disclosure path in `SECURITY.md` within 10 seconds. Every TS source file carries a license header, enforced by `pnpm headers:check` in CI (workflow change owned by `team-release`; this track ships the script and the data). `pnpm verify` is green.

---

_Generated for Conductor track docs-and-trust-signals_20260503._
