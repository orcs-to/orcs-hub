import type { AgentEvent, ErrorReport, ToolId } from "@orcs-to/core";
import { toolId as toToolId } from "@orcs-to/core";
import type { OpenAIChatStreamChunk, OpenAIToolCallDelta } from "./config.js";

/**
 * In-flight tool-call accumulator. The OpenAI streaming protocol sends
 * tool calls as deltas indexed by `index`: each chunk may add an `id`,
 * a `function.name`, or extend the `function.arguments` string. We
 * accumulate until the choice's `finish_reason` arrives, then emit a
 * single `tool-call` event per assembled call.
 */
type ToolCallAccumulator = {
  id?: string;
  name?: string;
  argsText: string;
};

/**
 * Translate an OpenRouter (OpenAI-compatible) streaming
 * `chat.completions.create({ stream: true })` flow into the orcs
 * `AgentEvent` stream. Pure async generator — no I/O, no time, no
 * randomness — so it is trivially testable in isolation.
 *
 * Mapping:
 *  - `delta.reasoning` / `delta.reasoning_content` → `thought`
 *    (OpenRouter-specific reasoning fields, emitted by reasoning
 *    models like `tencent/hy3-preview:free`, `deepseek-r1`,
 *    `anthropic/claude-3.7-sonnet:thinking`)
 *  - `delta.content`                              → buffered, emitted
 *    once at terminal as the `completed.finalAnswer`
 *  - `delta.tool_calls[i]`                        → accumulated by
 *    `index`, emitted as `tool-call` once the assistant turn ends
 *    (`finish_reason !== null`)
 *  - `finish_reason: "stop" | "length" | ...`     → `completed`
 *  - thrown error during iteration                → `failed`
 *  - stream ends with no terminal                 → synthetic `failed`
 *
 * If `finish_reason === "tool_calls"` the mapper still emits
 * `completed` with whatever `content` was accumulated (often empty);
 * the run engine is responsible for executing the tool and feeding
 * back the result on a follow-up turn. v0 does not loop in-adapter.
 */
export async function* mapOpenRouterStreamToAgentEvents(
  source: AsyncIterable<OpenAIChatStreamChunk>,
  options: { readonly now: () => Date } = { now: () => new Date() },
): AsyncIterable<AgentEvent> {
  const now = options.now;

  let contentBuffer = "";
  const toolCalls = new Map<number, ToolCallAccumulator>();
  let terminated = false;
  let finishReason: string | null | undefined;

  try {
    for await (const chunk of source) {
      const choices = chunk.choices ?? [];
      for (const choice of choices) {
        const delta = choice.delta ?? {};

        // Reasoning fields are OpenRouter extensions — emit as
        // `thought` so receipts render reasoning identically across
        // adapters.
        const reasoningText = pickReasoningText(delta);
        if (reasoningText) {
          yield { kind: "thought", text: reasoningText, at: now() };
        }

        if (typeof delta.content === "string" && delta.content.length > 0) {
          contentBuffer += delta.content;
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            accumulateToolCall(toolCalls, tc);
          }
        }

        if (choice.finish_reason !== null && choice.finish_reason !== undefined) {
          finishReason = choice.finish_reason;
        }
      }
    }
  } catch (error) {
    yield {
      kind: "failed",
      error: toErrorReport(error),
      at: now(),
    };
    return;
  }

  // Emit any accumulated tool-calls before the terminal event so the
  // run engine sees them in causal order.
  for (const tc of toolCalls.values()) {
    if (!tc.name && !tc.id) continue;
    yield {
      kind: "tool-call",
      toolId: synthesizeToolId(tc.name, tc.id ?? ""),
      input: parseToolArgs(tc.argsText),
      at: now(),
    };
  }

  if (finishReason !== undefined) {
    terminated = true;
    yield {
      kind: "completed",
      finalAnswer: contentBuffer,
      at: now(),
    };
    return;
  }

  if (!terminated) {
    yield {
      kind: "failed",
      error: {
        code: "no-result",
        message: "OpenRouter stream ended without a finish_reason",
      },
      at: now(),
    };
  }
}

const pickReasoningText = (delta: {
  reasoning?: string | null;
  reasoning_content?: string | null;
}): string => {
  // OpenRouter has emitted both `reasoning` (newer) and
  // `reasoning_content` (compatibility) on different model families.
  // Concatenate both so we never silently drop a stream.
  const a = typeof delta.reasoning === "string" ? delta.reasoning : "";
  const b = typeof delta.reasoning_content === "string" ? delta.reasoning_content : "";
  return a + b;
};

const accumulateToolCall = (
  acc: Map<number, ToolCallAccumulator>,
  delta: OpenAIToolCallDelta,
): void => {
  const idx = delta.index;
  let entry = acc.get(idx);
  if (!entry) {
    entry = { argsText: "" };
    acc.set(idx, entry);
  }
  if (typeof delta.id === "string" && delta.id.length > 0) {
    entry.id = delta.id;
  }
  const fn = delta.function;
  if (fn) {
    if (typeof fn.name === "string" && fn.name.length > 0) {
      entry.name = fn.name;
    }
    if (typeof fn.arguments === "string") {
      entry.argsText += fn.arguments;
    }
  }
};

const parseToolArgs = (argsText: string): unknown => {
  if (argsText.length === 0) return null;
  try {
    return JSON.parse(argsText);
  } catch {
    // Model produced malformed JSON; surface the raw string so the
    // caller can debug rather than swallowing the trace.
    return argsText;
  }
};

const synthesizeToolId = (name: string | undefined, sdkToolUseId: string): ToolId => {
  const safeName = name && name.length > 0 ? name : "unknown";
  const safeId = sdkToolUseId && sdkToolUseId.length > 0 ? sdkToolUseId : "unknown";
  // `claude:` prefix is intentional cross-adapter consistency — the
  // run engine treats any `claude:` prefix as a synthetic
  // round-trippable ID. The adapter's runtime is recorded separately
  // on the orc, so the prefix only encodes the synthesis scheme.
  return toToolId(`claude:${safeName}:${safeId}`);
};

const toErrorReport = (error: unknown): ErrorReport => {
  if (error instanceof Error) {
    return {
      code: error.name || "OpenRouterError",
      message: error.message || "unknown OpenRouter error",
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  if (typeof error === "string") {
    return { code: "OpenRouterError", message: error };
  }
  try {
    return { code: "OpenRouterError", message: JSON.stringify(error) };
  } catch {
    return { code: "OpenRouterError", message: "non-serializable OpenRouter error" };
  }
};
