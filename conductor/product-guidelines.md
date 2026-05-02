# Product Guidelines — orcs

## Voice & Tone

**Concise and direct.** Terse, infrastructure-native, declarative. No marketing fluff.

Models: Stripe docs, Linear changelog, Temporal docs. Prefer "Mission failed: budget exceeded" over "Oops! It looks like your mission ran out of credits."

Avoid:
- Marketing superlatives ("revolutionary", "next-generation", "world-class")
- Anthropomorphizing agents ("your AI teammate is excited to help")
- Apologetic UX text ("Sorry, something went wrong")
- Emoji in product copy unless the user explicitly opts in

## Design Principles

1. **Mission is the atomic primitive.** Not chat, not agent, not workflow. Every screen and API answers: "what mission, who owns it, what's the receipt?"
2. **Reversible by default.** Every action runs in a sandbox; nothing touches production without an explicit checkpoint and approval.
3. **Show only what must be decided.** Hide the trace, surface the decision. The UI is air-traffic-control, not a chat log.
4. **Protocol-native, vendor-agnostic.** MCP for tools, A2A for agents, OTel for traces. Agents and runtimes are adapters, never foundations.
5. **One codebase, two deployments.** OSS and Cloud differ only by adapter implementations behind sacred interfaces (`RunEngine`, `SandboxProvider`, `AgentAdapter`, `AuthProvider`, `StorageProvider`, `BillingProvider`, `TelemetryProvider`, `ToolProvider`).
6. **Security is the product, not a feature.** OWASP LLM Top 10 and Agent Cheat Sheet risks (prompt injection, tool abuse, excessive agency, memory poisoning, identity/privilege abuse) are first-class concerns from v0.
7. **Minimalist surface, engineered core.** Small UI vocabulary (Mission, Orc, Clan, Skill, Tool, Sandbox, Checkpoint, Receipt). No node canvas, no marketplace, no AI-company simulator in v0.

## Vocabulary Discipline

The canonical primitives are: **Mission, Orc, Clan, Skill, Tool, Sandbox, Checkpoint, Receipt.**

Do not introduce synonyms in user-facing copy or APIs without justification:

| ✗ Don't say | ✓ Say |
|-------------|-------|
| agent, bot, assistant, worker | **orc** |
| task, ticket, issue, job | **mission** |
| team, squad, group | **clan** |
| run, execution, trace | **mission run** (one execution attempt of a mission) |
| log, output, result | **receipt** (the trust artifact) |
| approval, gate, review | **checkpoint** |

CLI verbs lean playful but clear: `summon`, `up`, `dispatch`, `assign`, `release`, `recall`. Verbs imply directionality of authority — the human commands; the system carries out.

## Receipt-First Documentation Rule

Every feature doc and API endpoint description must answer: **"What does this produce in the receipt?"** The receipt is the trust contract; if a feature doesn't show up in the receipt, it doesn't exist for the operator.

## Accessibility & i18n

Deferred to v0.2+. v0 is English-only with no enforced WCAG audit, but components must avoid hardcoded strings (use a string registry) so future i18n is mechanical, not architectural.
