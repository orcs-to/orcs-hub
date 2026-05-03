# Governance

orcs is a small project with a flat maintainer model. Decisions follow this hierarchy of authority:

1. **Sacred interfaces** (`packages/core/src/providers/*.ts`) and ADRs (in `conductor/`) require maintainer consensus and a recorded rationale before changing.
2. **Mission, Receipt, Checkpoint, and other domain primitives** require maintainer review.
3. **Adapters, apps, and tooling** can be evolved by any contributor via PR with one maintainer approval.
4. **Documentation, examples, and CI** can be merged by maintainers without external review for trivial fixes.

## Maintainers

Initial maintainer: see `.github/CODEOWNERS` once published.

New maintainers are nominated by existing maintainers based on sustained contribution (typically 6+ merged PRs across multiple subsystems, plus demonstrated good judgment in reviews).

## Decision-making

Default mode is "lazy consensus": a proposal sits open for 72 hours; if no maintainer objects, it lands. Objections are resolved through discussion in the PR or issue.

Architecture decisions are recorded in `conductor/` — start a new track with `/conductor:new-track` (or its file-based equivalent) to propose a non-trivial change.

## Releases

Releases are driven by [Changesets](./RELEASING.md). Anyone can add a changeset; a maintainer merges the resulting "Version Packages" PR to publish.
