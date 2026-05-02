import type { AgentEvent, ErrorReport, ToolId } from "@orcs-to/core";
import { toolId as toToolId } from "@orcs-to/core";
import type {
  SdkAssistantMessage,
  SdkContentBlock,
  SdkMessage,
  SdkResultMessage,
  SdkUserMessage,
} from "./config.js";

/**
 * Translate the SDK's streamed `SdkMessage` flow into the orcs
 * `AgentEvent` stream. Pure async generator — no I/O, no time, no
 * randomness — so it is trivially testable in isolation.
 *
 * Mapping:
 *  - `assistant` text block        → `thought`         (intermediate)
 *  - `assistant` thinking block    → `thought`
 *  - `assistant` redacted_thinking → `thought`         ("[redacted thinking]")
 *  - `assistant` tool_use block    → `tool-call`
 *  - `user` message containing
 *      tool_result blocks          → `tool-result`     (one per block)
 *  - `result` (success)            → `completed`
 *  - `result` (error_*)            → `failed`
 *
 * Other SDK message kinds (system init, status, compact_boundary, …) are
 * silently skipped — they carry session metadata, not work product.
 *
 * If the SDK stream ends without a terminal `result` (or before one
 * arrives, e.g. the underlying iterator throws), the mapper yields a
 * synthetic `failed` event so callers always observe a terminal event.
 */
export async function* mapSdkEventsToAgentEvents(
  source: AsyncIterable<SdkMessage>,
  options: { readonly now: () => Date } = { now: () => new Date() },
): AsyncIterable<AgentEvent> {
  const now = options.now;
  let terminated = false;

  try {
    for await (const msg of source) {
      if (msg.type === "assistant") {
        yield* mapAssistantMessage(msg as SdkAssistantMessage, now);
        continue;
      }
      if (msg.type === "user") {
        yield* mapUserMessage(msg as SdkUserMessage, now);
        continue;
      }
      if (msg.type === "result") {
        yield mapResultMessage(msg as SdkResultMessage, now);
        terminated = true;
        return;
      }
      // Other SDK kinds (`system`, `status`, `compact_boundary`, ...) are
      // intentionally swallowed — they carry session metadata, not work.
    }
  } catch (error) {
    yield {
      kind: "failed",
      error: toErrorReport(error),
      at: now(),
    };
    terminated = true;
    return;
  }

  if (!terminated) {
    yield {
      kind: "failed",
      error: {
        code: "no-result",
        message: "SDK stream ended without a result message",
      },
      at: now(),
    };
  }
}

const mapAssistantMessage = function* (
  msg: SdkAssistantMessage,
  now: () => Date,
): Generator<AgentEvent> {
  for (const block of msg.message.content) {
    const event = mapContentBlock(block, now);
    if (event) yield event;
  }
};

const mapUserMessage = function* (msg: SdkUserMessage, now: () => Date): Generator<AgentEvent> {
  // The SDK ships tool results back as a synthetic user message whose
  // content array contains `tool_result` blocks. Older SDK shapes set
  // `tool_use_result` directly on the message; we honor both.
  const content = msg.message.content;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (isToolResultBlock(block)) {
        yield {
          kind: "tool-result",
          toolId: synthesizeToolId(undefined, block.tool_use_id),
          output: block.content ?? msg.tool_use_result ?? null,
          at: now(),
        };
      }
    }
    return;
  }
  // Legacy shape: top-level `tool_use_result` with no content blocks.
  if (msg.tool_use_result !== undefined && msg.parent_tool_use_id) {
    yield {
      kind: "tool-result",
      toolId: synthesizeToolId(undefined, msg.parent_tool_use_id),
      output: msg.tool_use_result,
      at: now(),
    };
  }
};

const mapContentBlock = (block: SdkContentBlock, now: () => Date): AgentEvent | null => {
  switch (block.type) {
    case "text": {
      const text = "text" in block && typeof block.text === "string" ? block.text : "";
      if (!text) return null;
      return { kind: "thought", text, at: now() };
    }
    case "thinking": {
      const text = "thinking" in block && typeof block.thinking === "string" ? block.thinking : "";
      if (!text) return null;
      return { kind: "thought", text, at: now() };
    }
    case "redacted_thinking": {
      return { kind: "thought", text: "[redacted thinking]", at: now() };
    }
    case "tool_use": {
      if (!("name" in block) || typeof block.name !== "string") return null;
      const id = "id" in block && typeof block.id === "string" ? block.id : "";
      const input = "input" in block ? block.input : null;
      return {
        kind: "tool-call",
        toolId: synthesizeToolId(block.name, id),
        input,
        at: now(),
      };
    }
    case "tool_result": {
      // `tool_result` arriving inside an assistant message is unusual but
      // handled defensively — emit it as a `tool-result` so traces are
      // not silently dropped.
      if (!isToolResultBlock(block)) return null;
      return {
        kind: "tool-result",
        toolId: synthesizeToolId(undefined, block.tool_use_id),
        output: block.content ?? null,
        at: now(),
      };
    }
    default: {
      // Unknown block kind — surface as a thought so reviewers see
      // *something* rather than silently losing the trace.
      return {
        kind: "thought",
        text: `[${block.type}]`,
        at: now(),
      };
    }
  }
};

const mapResultMessage = (msg: SdkResultMessage, now: () => Date): AgentEvent => {
  if (msg.subtype === "success") {
    return { kind: "completed", finalAnswer: msg.result, at: now() };
  }
  const errMessage =
    msg.errors && msg.errors.length > 0 ? (msg.errors[0] ?? msg.subtype) : msg.subtype;
  return {
    kind: "failed",
    error: { code: msg.subtype, message: errMessage },
    at: now(),
  };
};

const synthesizeToolId = (name: string | undefined, sdkToolUseId: string): ToolId => {
  const safeName = name && name.length > 0 ? name : "unknown";
  const safeId = sdkToolUseId && sdkToolUseId.length > 0 ? sdkToolUseId : "unknown";
  return toToolId(`claude:${safeName}:${safeId}`);
};

const isToolResultBlock = (
  block: SdkContentBlock,
): block is {
  readonly type: "tool_result";
  readonly tool_use_id: string;
  readonly content?: unknown;
  readonly is_error?: boolean;
} => {
  return (
    block.type === "tool_result" &&
    "tool_use_id" in block &&
    typeof (block as { tool_use_id: unknown }).tool_use_id === "string"
  );
};

const toErrorReport = (error: unknown): ErrorReport => {
  if (error instanceof Error) {
    return {
      code: error.name || "SdkError",
      message: error.message || "unknown SDK error",
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  if (typeof error === "string") {
    return { code: "SdkError", message: error };
  }
  try {
    return { code: "SdkError", message: JSON.stringify(error) };
  } catch {
    return { code: "SdkError", message: "non-serializable SDK error" };
  }
};
