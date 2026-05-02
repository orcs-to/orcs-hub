# Product Definition — orcs

## Name

**orcs** (product) — repo: **orcs-hub** — npm scope: `@orcs-to/*`

## One-line Description

Missions in. Receipts out. — an open-source orchestration system for delegating, supervising, and auditing AI agent work.

## Problem

Humans struggle to safely delegate work to AI agents. Current tools force a tradeoff between micromanaging prompts/chats and losing visibility, control, and auditability over what agents actually do.

The hard problem isn't the AI interface — it's coordination under uncertainty: delegation, review, state, and trust. Existing categories solve fragments:

- **Agent frameworks** (LangGraph, CrewAI, Mastra) — execution, weak human control surface
- **Workflow builders** (n8n, Dify) — deterministic flows, weak for open-ended delegation
- **Chat surfaces** — conversation, bad for state/audit/scale
- **Coding agents** (Codex, Claude Code) — domain-specific workers
- **Observability** (LangSmith, Langfuse) — post-hoc, not a delegation UX
- **Control planes** (PaperclipAI) — promising, but tied to the "AI company" metaphor

There is no Git/PR/CI equivalent for agentic work: no reversible delegation, no work receipts, no risk-based checkpoints, no shared authority graph across agents, tools, and humans.

## Target Users

**v0.1 ICP**: engineering teams supervising coding agents (Claude Code, Codex, Copilot, OpenHands) across GitHub issues, PRs, and sandboxes. Engineering already has the cultural primitives (Git, PRs, CI, review, sandboxes) — orcs maps cleanly.

**Expansion**: broader knowledge-work teams (research, growth, support, ops, finance) as the platform matures and the mission/receipt primitives are validated beyond code.

## Goals

1. **Maximize human leverage per unit of trust** — let humans direct AI agents toward goals/missions at maximum capacity without micromanaging prompts, chats, or steps. Minimize supervision cost while preserving evidence and rollback.
2. **Be the "PR for agentic work"** — every mission produces a reviewable receipt: plan + actions + tool calls + artifacts + tests + costs + approvals + final answer.
3. **Be protocol-native** — MCP for tools, A2A for agent interop, OpenTelemetry for traces. One codebase runs locally (OSS, `npx @orcs-to/orcs summon`) and powers the hosted SaaS without rewrite.

## Core Primitives

The system vocabulary. These are sacred — do not introduce synonyms in user-facing copy or APIs without justification.

| Primitive | Definition |
|-----------|------------|
| **Mission** | The atomic unit of delegation. Objective + context + constraints + definition-of-done + owner + assignee + risk + budget + deadline + approval policy. The Linear issue evolved into an executable contract. |
| **Orc** | A delegatable worker. Wraps Claude Code, Codex, OpenHands, a LangGraph workflow, a CrewAI crew, a Mastra agent, a human, or a custom script. Capabilities + tools + permissions + memory scope + runtime + cost model. |
| **Clan** | A team of orcs. Members + chain of command + escalation policy. |
| **Skill** | A reusable capability bundle. Instructions + required tools + required permissions + tests + examples. |
| **Tool** | A capability, usually MCP-backed. Provider + protocol + schema + auth + risk class. |
| **Sandbox** | The isolated execution environment. Runtime + filesystem + env + secrets + network policy + TTL. |
| **Checkpoint** | A decision gate. Reason + required reviewer + options (approve / reject / edit / escalate) + evidence. |
| **Receipt** | The final trust artifact. Plan + actions + tool calls + files changed + artifacts + approvals + tests + evals + costs + risks + final answer. |

## Positioning

| Versus | Difference |
|--------|------------|
| **Paperclip** | Paperclip simulates a company of agents. orcs orchestrates delegated work across any agent, workflow, or tool. |
| **LangGraph / CrewAI / Mastra** | They are execution frameworks. orcs is the human control plane above execution frameworks. |
| **n8n / Dify** | They build flows. orcs governs missions. |
| **Langfuse / LangSmith / Braintrust** | They inspect traces. orcs turns traces into accountable work receipts. |
| **Codex / Claude Code / Copilot** | They perform work. orcs assigns, supervises, budgets, approves, and audits the work. |

## Distribution

- **OSS**: self-hosted control plane, local agents, MCP, GitHub/Linear adapters. `npx @orcs-to/orcs summon --yes`.
- **Cloud**: hosted control plane, managed sandboxes, auth, teams, secrets, observability, collaboration.
- **Enterprise** (later): SSO, audit, VPC, policy packs, compliance, private runners.

The cloud is a deployment of the OSS system, not a separate codebase.

## v0.1 Scope

The killer demo: **create a GitHub issue → assign to an orc → it works in a sandbox → opens PR → tests run → human approves → receipt is stored.**

Ship only:

- Local install via `npx @orcs-to/orcs`
- Web UI: mission list, mission detail
- Create mission
- One orc adapter (Claude Code or Codex/OpenHands)
- GitHub integration
- Sandbox execution (local Docker)
- Human approval checkpoint
- Receipt generation
- Cost/log timeline
- Local Postgres persistence

Explicitly **out of scope** for v0:

- Marketplace
- Complex org chart
- Multi-agent swarm orchestration
- Visual workflow builder
- "Autonomous AI company" demo

## Taglines

- **Missions in. Receipts out.** *(primary)*
- Delegate work, not prompts.
- The control plane for agentic work.
- Run agents like infrastructure.
