/**
 * Minimal slice of the `@anthropic-ai/claude-agent-sdk` surface that this
 * adapter actually consumes. Defining it locally — instead of re-exporting
 * the SDK's full `Options` / `Query` / `SDKMessage` types — keeps the
 * adapter trivially mockable in unit tests and immune to upstream churn
 * in fields we never read.
 *
 * Shape lifted from `@anthropic-ai/claude-agent-sdk` 0.2.x. If the SDK
 * renames or re-shapes these in a future major, the adapter is the only
 * place to update.
 */

/**
 * Options forwarded to `query()`. Mirrors the subset of the SDK's
 * `Options` we set; everything else is intentionally absent so test
 * fakes only have to honor the fields we use.
 */
export type ClaudeAgentSdkQueryOptions = {
  readonly systemPrompt?: string;
  readonly allowedTools?: readonly string[];
  readonly abortController?: AbortController;
  readonly model?: string;
};

/**
 * SDK message shapes the adapter inspects. The SDK ships ~30 message
 * subtypes; we only need to pattern-match the four documented in the
 * spec (`assistant`, `user`, `result`, plus a fallback for anything we
 * pass through unmodified).
 *
 * The shape is intentionally permissive (`unknown` for nested SDK-specific
 * payloads) so the adapter compiles against any 0.2.x SDK version.
 */
export type SdkAssistantMessage = {
  readonly type: "assistant";
  readonly message: {
    readonly content: ReadonlyArray<SdkContentBlock>;
  };
};

export type SdkUserMessage = {
  readonly type: "user";
  readonly message: {
    readonly content?: ReadonlyArray<SdkContentBlock> | string;
  };
  readonly tool_use_result?: unknown;
  readonly parent_tool_use_id?: string | null;
};

export type SdkResultMessage =
  | {
      readonly type: "result";
      readonly subtype: "success";
      readonly result: string;
      readonly is_error?: boolean;
    }
  | {
      readonly type: "result";
      readonly subtype:
        | "error_during_execution"
        | "error_max_turns"
        | "error_max_budget_usd"
        | "error_max_structured_output_retries";
      readonly is_error?: boolean;
      readonly errors?: ReadonlyArray<string>;
    };

/**
 * Fallback for SDK message kinds we do not act on (system init,
 * compact_boundary, status, etc.). Carrying `type: string` keeps the
 * exhaustiveness check honest in the mapper.
 */
export type SdkOtherMessage = {
  readonly type: string;
  readonly subtype?: string;
};

export type SdkMessage = SdkAssistantMessage | SdkUserMessage | SdkResultMessage | SdkOtherMessage;

/**
 * Content blocks inside an `assistant` message (or, in the case of
 * `tool_result`, inside a synthetic `user` message). Mirrors
 * `@anthropic-ai/sdk` `BetaContentBlock` for the kinds we handle.
 */
export type SdkContentBlock =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "thinking"; readonly thinking: string }
  | { readonly type: "redacted_thinking"; readonly data?: string }
  | {
      readonly type: "tool_use";
      readonly id: string;
      readonly name: string;
      readonly input: unknown;
    }
  | {
      readonly type: "tool_result";
      readonly tool_use_id: string;
      readonly content?: unknown;
      readonly is_error?: boolean;
    }
  | { readonly type: string; readonly [key: string]: unknown };

/**
 * The single SDK function this adapter depends on. The real export is
 * `query` from `@anthropic-ai/claude-agent-sdk`; tests substitute a
 * factory that yields canned `SdkMessage`s.
 */
export type ClaudeAgentSdk = {
  readonly query: (params: {
    readonly prompt: string;
    readonly options?: ClaudeAgentSdkQueryOptions;
  }) => AsyncIterable<SdkMessage>;
};

/**
 * Constructor dependencies for `ClaudeCodeAgentAdapter`. The SDK is
 * injected so unit tests can supply a fake without booting a Claude
 * process or holding an `ANTHROPIC_API_KEY`.
 */
export type ClaudeCodeAgentAdapterDeps = {
  readonly sdk: ClaudeAgentSdk;
  /**
   * Optional model override. When unset the SDK chooses a default from
   * env / settings. Per-orc model overrides are a follow-up track.
   */
  readonly model?: string;
};
