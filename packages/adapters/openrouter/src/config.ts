/**
 * Minimal slice of the `openai` Node SDK surface this adapter actually
 * consumes. Defining it locally — instead of re-exporting the SDK's full
 * `OpenAI` / `ChatCompletionChunk` types — keeps the adapter trivially
 * mockable in unit tests and immune to upstream churn in fields we never
 * read.
 *
 * The shapes are deliberately permissive: the SDK ships strongly-typed
 * `ChatCompletionChunk` definitions but OpenRouter extends them with
 * `delta.reasoning` / `delta.reasoning_content` which the upstream types
 * do not include. We narrow from `unknown` in the mapper.
 */

/**
 * One chunk yielded by `chat.completions.create({ stream: true })`. The
 * SDK's strongly-typed shape is `ChatCompletionChunk` from
 * `openai/resources/chat`; this is the subset we consume.
 */
export type OpenAIChatStreamChunk = {
  readonly id?: string;
  readonly choices?: ReadonlyArray<{
    readonly index?: number;
    readonly delta?: OpenAIChatStreamDelta;
    readonly finish_reason?: string | null;
  }>;
};

/**
 * The `delta` field inside one streamed choice. `content` and
 * `tool_calls` mirror upstream OpenAI; `reasoning` and
 * `reasoning_content` are OpenRouter-specific extensions emitted by
 * reasoning models (`tencent/hy3-preview:free`, `deepseek-r1`,
 * `anthropic/claude-3.7-sonnet:thinking`, ...).
 *
 * The OpenAI SDK's typings do not include the reasoning fields; the
 * mapper narrows from `unknown` for those.
 */
export type OpenAIChatStreamDelta = {
  readonly role?: "system" | "user" | "assistant" | "tool" | string;
  readonly content?: string | null;
  readonly reasoning?: string | null;
  readonly reasoning_content?: string | null;
  readonly tool_calls?: ReadonlyArray<OpenAIToolCallDelta>;
};

/**
 * A streamed tool-call fragment. The OpenAI streaming protocol sends
 * tool calls as deltas: each chunk carries an `index`, optionally an
 * `id`, optionally a `function.name`, and incrementally builds the
 * `function.arguments` string. We only emit a `tool-call` event after
 * the `id` and `function.name` are known and the assistant turn ends.
 */
export type OpenAIToolCallDelta = {
  readonly index: number;
  readonly id?: string;
  readonly type?: "function" | string;
  readonly function?: {
    readonly name?: string;
    readonly arguments?: string;
  };
};

/**
 * Tool definition the adapter forwards to OpenAI. Mirrors the SDK's
 * `ChatCompletionTool` for the function-calling shape we use.
 */
export type OpenAIChatTool = {
  readonly type: "function";
  readonly function: {
    readonly name: string;
    readonly description?: string;
    readonly parameters?: Record<string, unknown>;
  };
};

/**
 * Parameters forwarded to `client.chat.completions.create()`. Only the
 * fields the adapter actually sets are listed.
 */
export type OpenAIChatCreateParams = {
  readonly model: string;
  readonly stream: true;
  readonly messages: ReadonlyArray<{
    readonly role: "system" | "user" | "assistant" | "tool";
    readonly content: string;
  }>;
  readonly tools?: ReadonlyArray<OpenAIChatTool>;
};

/**
 * Per-call options forwarded to the SDK's `create()` request method.
 * The OpenAI Node SDK accepts a second positional `RequestOptions`
 * argument; `signal` is the only field we set.
 */
export type OpenAIChatCreateRequestOptions = {
  readonly signal?: AbortSignal;
};

/**
 * The single SDK function this adapter depends on. The real export is
 * `new OpenAI(...).chat.completions.create`; tests substitute a factory
 * that yields canned chunks.
 */
export type OpenAIClient = {
  readonly chat: {
    readonly completions: {
      readonly create: (
        params: OpenAIChatCreateParams,
        options?: OpenAIChatCreateRequestOptions,
      ) => Promise<AsyncIterable<OpenAIChatStreamChunk>> | AsyncIterable<OpenAIChatStreamChunk>;
    };
  };
};

/**
 * Constructor dependencies for `OpenRouterAgentAdapter`. The OpenAI
 * client is injected so unit tests can supply a fake without holding an
 * `OPENROUTER_API_KEY` or hitting the network. When omitted (production
 * use) the adapter constructs a real `OpenAI` instance pointed at
 * OpenRouter from `apiKey` + `baseURL`.
 */
export type OpenRouterAgentAdapterDeps = {
  /**
   * OpenRouter API key. Required even when `openai` is supplied so the
   * dependency contract stays explicit.
   */
  readonly apiKey: string;
  /**
   * OpenRouter model slug, e.g. `anthropic/claude-3.5-sonnet`,
   * `tencent/hy3-preview:free`, `deepseek/deepseek-r1`.
   */
  readonly model: string;
  /**
   * OpenAI-compatible base URL. Defaults to
   * `https://openrouter.ai/api/v1`. Override for self-hosted gateways.
   */
  readonly baseURL?: string;
  /**
   * `HTTP-Referer` header OpenRouter records on every call. Identifies
   * the calling app in OpenRouter's analytics dashboard.
   */
  readonly httpReferer?: string;
  /**
   * `X-Title` header — OpenRouter renders this as the calling app name
   * in their analytics dashboard.
   */
  readonly appName?: string;
  /**
   * Pre-built OpenAI client. When unset the adapter constructs one
   * lazily from `apiKey` + `baseURL` on first dispatch. Tests inject a
   * fake here.
   */
  readonly openai?: OpenAIClient;
};

export const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
