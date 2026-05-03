<!--
Thanks for contributing to orcs!

PRs follow Conventional Commits (`feat`, `fix`, `chore`, `docs`,
`refactor`, `test`, `build`, `ci`, `perf`, `style`, `revert`) with a
package scope (e.g., `feat(adapter/docker): ...`).
-->

## What

<!-- One-paragraph description of the change. -->

## Why

<!-- Link to the issue or track this addresses. -->

Closes #

## Checklist

- [ ] Conventional Commits format (`<type>(<scope>): <description>`)
- [ ] `pnpm verify` is green locally (with the standard `ORCS_SKIP_*` flags as needed)
- [ ] Changeset added (`pnpm changeset`) if a published package changed
- [ ] Tests added/updated (TDD policy in `conductor/workflow.md`)
- [ ] If a sacred interface changed, ADR added to `conductor/`
- [ ] Per-package README updated if user-facing surface changed
