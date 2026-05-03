import type { AgentAdapter, AgentCapabilities, AgentEvent, DispatchInput } from "@orcs-to/core";
import {
  DEFAULT_OPENROUTER_BASE_URL,
  type OpenAIChatCreateParams,
  type OpenAIChatTool,
  type OpenAIClient,
  type OpenRouterAgentAdapterDeps,
} from "./config.js";
import { mapOpenRouterStreamToAgentEvents } from "./openrouter-stream-mapper.js";
import { buildSystemPrompt } from "./system-prompt.js";

/**
 * Real `AgentAdapter` backed by the official `openai` Node SDK pointed
 * at OpenRouter's OpenAI-compatible `/api/v1` surface. Builds a stable
 * system prompt from the mission, forwards the orc's allowed tool list,
 * and translates the SDK's streamed `ChatCompletionChunk` flow into the
 * orcs `AgentEvent` stream consumed by the Temporal workflow in
 * `apps/worker`.
 *
 * The OpenAI client is injected via `deps.openai` so tests can
 * substitute a fake without holding an `OPENROUTER_API_KEY` or hitting
 * the network. Production use omits `deps.openai`; the adapter then
 * lazy-constructs a real `OpenAI` instance on first dispatch.
 */
export class OpenRouterAgentAdapter implements AgentAdapter {
  private readonly deps: OpenRouterAgentAdapterDeps;
  private cachedClient: OpenAIClient | undefined;

  constructor(deps: OpenRouterAgentAdapterDeps) {
    if (!deps.apiKey) {
      throw new Error("OpenRouterAgentAdapter: deps.apiKey is required");
    }
    if (!deps.model) {
      throw new Error("OpenRouterAgentAdapter: deps.model is required");
    }
    this.deps = deps;
    if (deps.openai) {
      this.cachedClient = deps.openai;
    }
  }

  capabilities(): AgentCapabilities {
    return {
      // Closest existing OrcRuntime kind for OpenAI-compatible HTTP
      // endpoints. The `OrcRuntime` union does not have a generic
      // `openai-compatible`; reusing `openai-agents-sdk` keeps the
      // type safe without a core change for this track.
      runtime: "openai-agents-sdk",
      supportsStreaming: true,
      supportsCancellation: true,
      supportsToolUse: true,
      // `critical` is intentionally excluded — those missions require
      // the workflow's manual approval policy to gate every step
      // regardless of adapter capability.
      supportedRiskLevels: ["low", "medium", "high"],
    };
  }

  async *dispatch(input: DispatchInput): AsyncIterable<AgentEvent> {
    const { mission, orc, signal } = input;

    if (signal?.aborted) {
      yield {
        kind: "failed",
        error: { code: "aborted", message: describeAbort(signal) },
        at: new Date(),
      };
      return;
    }

    let client: OpenAIClient;
    try {
      client = await this.getClientAsync();
    } catch (error) {
      yield {
        kind: "failed",
        error: toFailedError(error),
        at: new Date(),
      };
      return;
    }
    const systemPrompt = buildSystemPrompt(mission);
    const tools = orc.toolIds.length > 0 ? buildTools(orc.toolIds) : undefined;

    const params: OpenAIChatCreateParams = {
      model: this.deps.model,
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: mission.objective },
      ],
      ...(tools ? { tools } : {}),
    };

    let stream: AsyncIterable<unknown>;
    try {
      const result = client.chat.completions.create(params, signal ? { signal } : {});
      // The SDK returns an `APIPromise<Stream<ChatCompletionChunk>>`
      // which is itself an awaitable AsyncIterable. Some test fakes
      // return the iterable synchronously. Handle both.
      stream = (await result) as AsyncIterable<unknown>;
    } catch (error) {
      yield {
        kind: "failed",
        error: signal?.aborted
          ? { code: "aborted", message: describeAbort(signal) }
          : toFailedError(error),
        at: new Date(),
      };
      return;
    }

    let terminalEmitted = false;
    try {
      // The mapper accepts the structurally-typed `OpenAIChatStreamChunk`;
      // cast through `unknown` so the `openai` SDK's stricter chunk type
      // narrows to ours without a runtime conversion.
      const typedStream = stream as AsyncIterable<import("./config.js").OpenAIChatStreamChunk>;
      for await (const event of mapOpenRouterStreamToAgentEvents(typedStream)) {
        if (event.kind === "completed" || event.kind === "failed") {
          terminalEmitted = true;
        }
        yield event;
        if (terminalEmitted) return;
      }
    } catch (error) {
      yield {
        kind: "failed",
        error: signal?.aborted
          ? { code: "aborted", message: describeAbort(signal) }
          : toFailedError(error),
        at: new Date(),
      };
      return;
    }

    if (!terminalEmitted) {
      yield {
        kind: "failed",
        error: signal?.aborted
          ? { code: "aborted", message: describeAbort(signal) }
          : { code: "no-result", message: "OpenRouter stream ended without a terminal event" },
        at: new Date(),
      };
    }
  }

  private async getClientAsync(): Promise<OpenAIClient> {
    if (this.cachedClient) return this.cachedClient;
    this.cachedClient = await buildRealOpenAIClient(this.deps);
    return this.cachedClient;
  }
}

const buildTools = (toolIds: ReadonlyArray<string>): ReadonlyArray<OpenAIChatTool> => {
  // v0: forward each allowed tool id as a function-style tool with no
  // parameter schema. The Temporal workflow's tool registry resolves
  // input shape externally; OpenRouter does not need a strict schema
  // to dispatch. A later track wires `ToolProvider.list()` here so
  // models see real input schemas.
  return toolIds.map((id) => ({
    type: "function",
    function: {
      name: id,
      description: `orcs tool ${id}`,
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: true,
      },
    },
  }));
};

const buildRealOpenAIClient = async (deps: OpenRouterAgentAdapterDeps): Promise<OpenAIClient> => {
  // Lazy-load the SDK so unit tests that supply `deps.openai` never
  // pay the import cost. Using `await import("openai")` keeps the
  // module out of the static import graph; consumers can replace the
  // adapter with a custom one and never load the SDK.
  const sdk = (await import("openai")) as unknown as {
    default: new (config: {
      apiKey: string;
      baseURL?: string;
      defaultHeaders?: Record<string, string>;
    }) => OpenAIClient;
  };
  const OpenAI = sdk.default;
  const headers: Record<string, string> = {};
  if (deps.httpReferer) headers["HTTP-Referer"] = deps.httpReferer;
  if (deps.appName) headers["X-Title"] = deps.appName;
  return new OpenAI({
    apiKey: deps.apiKey,
    baseURL: deps.baseURL ?? DEFAULT_OPENROUTER_BASE_URL,
    ...(Object.keys(headers).length > 0 ? { defaultHeaders: headers } : {}),
  });
};

const describeAbort = (signal: AbortSignal): string => {
  const reason = signal.reason;
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  return "dispatch aborted";
};

const toFailedError = (
  error: unknown,
): { readonly code: string; readonly message: string; readonly stack?: string } => {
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
