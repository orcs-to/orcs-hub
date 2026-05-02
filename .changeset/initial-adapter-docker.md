---
"@orcs-to/adapter-docker": minor
---

Initial public release of `@orcs-to/adapter-docker`.

- `DockerSandboxProvider` — real Docker-backed `SandboxProvider`
  implementation using dockerode 4.x. Honors `NetworkPolicy`
  (`isolated` → `--network=none`, `open` → bridge, `allowlist`
  recorded but not enforced in v0). Per-container TTL watchdog with
  `HostConfig.AutoRemove` backstop. `upload` / `download` move byte
  streams via the Docker Engine archive endpoint (no shelling out).
  `snapshot` returns `snapshot-unsupported` (deferred). All methods
  accept `AbortSignal`.
- `MemoryDockerSandboxProvider` — in-memory variant for downstream
  unit tests without a Docker daemon. Mirrors the real provider's
  external shape so callers can swap without test churn.
- Passes `runSandboxProviderContract` from `@orcs-to/core` against
  both implementations. Real-Docker integration tests are gated by
  `ORCS_SKIP_DOCKER_INTEGRATION=1`.
