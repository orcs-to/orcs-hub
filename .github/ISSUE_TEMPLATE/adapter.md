---
name: New adapter
about: Propose an implementation of one of the 8 sacred provider interfaces
title: "adapter: "
labels: ["adapter", "triage"]
---

## Which interface

<!-- Pick one from packages/core/src/providers/ -->

- [ ] RunEngine
- [ ] SandboxProvider
- [ ] AgentAdapter
- [ ] ToolProvider
- [ ] AuthProvider
- [ ] BillingProvider
- [ ] StorageProvider
- [ ] TelemetryProvider

## Backing technology

<!-- What does this wrap? (e.g., "OpenAI Codex CLI", "Cloudflare R2", "Datadog APM") -->

## Why orcs needs this

<!--
What use case is unblocked? What can't users do today that this enables?
-->

## Configuration

<!-- What env vars / config does the adapter expect? -->

## Test plan

<!--
Which contract suite from packages/core/src/providers/__contracts__/ will
this run against? Any integration test gating env (e.g., FOO_API_KEY)?
-->

## Risks / open questions
