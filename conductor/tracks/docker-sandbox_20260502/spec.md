# Specification: Docker SandboxProvider

**Track ID:** docker-sandbox_20260502
**Type:** Feature
**Created:** 2026-05-02
**Status:** Active

## Summary

Ship a real `SandboxProvider` backed by local Docker, in a new package
`@orcs-to/adapter-docker` (`packages/adapters/docker`). The adapter implements
the full `SandboxProvider` contract from `@orcs-to/core` —
`create / exec / upload / download / snapshot / destroy` — with `AbortSignal`
plumbing throughout, network-policy enforcement, and a TTL watchdog.

## Context

`SandboxProvider` is one of the eight sacred provider interfaces locked in by
the `repo-skeleton_20260502` track. The OSS distribution requires a working
Docker-backed implementation so that `npx @orcs-to/orcs summon` can stand up
isolated mission sandboxes on a laptop. The cloud distribution will later
swap this adapter for `E2BSandboxProvider` without touching mission code.

This track makes the Mission lifecycle executable end-to-end on a single
host: a worker can allocate a sandbox, run an agent inside it, stream files
in and out, and tear it down on TTL expiry or explicit destroy.

## User Story

- **As an orcs operator running OSS on my laptop**, I want missions to
  execute in real Docker containers so that agents can run code in
  isolation without polluting my host or each other.
- **As an orcs maintainer**, I want the adapter to satisfy the contract
  test suite from `@orcs-to/core` so that swapping in a different
  `SandboxProvider` (E2B, Firecracker) is a configuration change, not
  a rewrite.

## Acceptance Criteria

- [ ] New package `@orcs-to/adapter-docker` lives at
      `packages/adapters/docker/` with `package.json`, `tsconfig.json`,
      `tsconfig.build.json`, `vitest.config.ts`, `src/index.ts`.
- [ ] Exports a `DockerSandboxProvider` class implementing
      `SandboxProvider`.
- [ ] `runSandboxProviderContract(() => new DockerSandboxProvider(...))`
      passes end-to-end against a real Docker daemon (gated by
      `ORCS_SKIP_DOCKER_INTEGRATION=1`).
- [ ] `create` pulls (if needed) and starts a container with the
      requested image, env, and TTL. Honors `NetworkPolicy`:
      `isolated` → `--network=none`; `allowlist` → recorded with a
      TODO link to a future egress-filter reverse-proxy track;
      `open` → default bridge.
- [ ] `exec` runs commands inside the container with optional cwd/env,
      captures stdout/stderr, returns exit code + duration.
- [ ] `upload` / `download` move byte streams via the Docker Engine API
      (tar over `PUT/GET /containers/{id}/archive`). No shelling out.
- [ ] `snapshot` returns `Result.err("snapshot-unsupported")`.
      `docker commit` is heavy and out of v0 scope.
- [ ] `destroy` stops + removes the container; idempotent against the
      provider's internal registry.
- [ ] TTL is enforced by a per-container watchdog timer that calls
      `destroy` on expiry. `destroy` cancels the watchdog.
- [ ] All adapter methods accept `AbortSignal` and reject with the
      provider's failure shape on cancel.
- [ ] Integration tests use `alpine:3.20` and skip cleanly when
      `ORCS_SKIP_DOCKER_INTEGRATION=1` is set.
- [ ] `pnpm verify` (typecheck + lint + test) green workspace-wide.
- [ ] `.changeset/initial-adapter-docker.md` adds a minor entry for
      `@orcs-to/adapter-docker`.

## Dependencies

- `repo-skeleton_20260502` — closed. Provides `SandboxProvider`
  interface, `runSandboxProviderContract`, and the workspace shape.
- External: `dockerode` 4.x for the Docker Engine API. Node 22 LTS.

## Out of Scope

- E2B / Firecracker / Modal adapters — separate tracks per provider.
- `snapshot` support — Docker commit is heavy; revisit when a real
  use case emerges.
- Egress allowlist enforcement at the network layer — needs a
  reverse-proxy egress filter; tracked as a follow-up. The `allowlist`
  policy is recorded on the `Sandbox` row but not enforced in v0.
- Container reuse across mission runs — every mission gets a fresh
  container.
- `docker-compose`-style multi-container orchestration.

## Technical Notes

- **Library, not shell**. Use `dockerode` 4.x. Shelling out to
  `docker` CLI breaks on Windows path semantics, complicates
  cancellation, and pollutes stderr.
- **TTL watchdog**. Per-container `setTimeout` registered at
  `create` time; cleared by `destroy`. On TTL expiry, the watchdog
  performs a best-effort destroy and removes the registry entry. If
  the host process exits before TTL, Docker's own auto-remove
  (`HostConfig.AutoRemove`) is set as a backstop.
- **upload/download via tar**. The Docker Engine archive endpoint
  speaks tar. The adapter packs a single-entry tar for `upload` and
  unpacks it for `download`. `tar-stream` 3.x is the de-facto choice.
- **`AbortSignal` semantics**. On abort during `create`, the
  in-flight container creation is best-effort destroyed. On abort
  during `exec`, the dockerode stream is destroyed and the call
  returns whatever was buffered with a non-zero `exitCode`.
- **In-memory provider for tests without Docker**. Optional
  `MemoryDockerSandboxProvider` mirrors `NoopSandboxProvider` for
  unit tests in downstream packages that don't have Docker available.
- **Failure mapping**. `image-not-found` returned for 404 on pull;
  `provider-error` for everything else (with `details: string`).
  `quota-exceeded` is not produced by Docker — left to future
  resource-limit logic.
- **Branded IDs**. Sandbox IDs are emitted as `docker-sbx-<random>`
  to keep them distinguishable in logs from no-op (`noop-sbx-`)
  and future E2B (`e2b-sbx-`) IDs.

## Definition of Done

A reviewer can run `pnpm --filter @orcs-to/adapter-docker test` on a
machine with Docker Desktop running and watch the contract suite
plus the integration suite go green against `alpine:3.20`. Setting
`ORCS_SKIP_DOCKER_INTEGRATION=1` skips the integration block but
still exercises pure-logic tests. `pnpm verify` is green at the
workspace level.

---

_Generated by Conductor. Review and edit as needed._
