# Changesets

This directory contains "changesets" describing changes to be released.

When you make a change to a published package (`@orcs-to/core`, `@orcs-to/db`, `@orcs-to/sdk`, adapters, etc.), run:

```bash
pnpm changeset
```

Pick the affected packages, the bump type (patch/minor/major), and write a one-line summary. A markdown file will be created here. Commit it alongside your change.

On merge to `main`, the release workflow consumes these files, bumps versions, regenerates changelogs, and publishes to npm.

Apps (`@orcs-to/web`, `@orcs-to/api`, `@orcs-to/worker`, `@orcs-to/cli`) are ignored — they are not published as standalone npm packages.
