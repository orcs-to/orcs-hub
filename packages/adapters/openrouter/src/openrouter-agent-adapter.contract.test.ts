import { runAgentAdapterContract } from "@orcs-to/core";
import type { OpenAIChatStreamChunk, OpenAIClient } from "./config.js";
import { OpenRouterAgentAdapter } from "./openrouter-agent-adapter.js";

/**
 * In-process fake OpenAI client that yields a single text chunk + a
 * terminal `finish_reason`. Lets the contract suite exercise the
 * adapter without holding an `OPENROUTER_API_KEY` or hitting the
 * network.
 */
const fakeClient: OpenAIClient = {
  chat: {
    completions: {
      create: () => {
        const chunks: ReadonlyArray<OpenAIChatStreamChunk> = [
          {
            choices: [
              { index: 0, delta: { content: "Working on the contract." }, finish_reason: null },
            ],
          },
          { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        ];
        return (async function* () {
          for (const c of chunks) yield c;
        })();
      },
    },
  },
};

runAgentAdapterContract(
  () =>
    new OpenRouterAgentAdapter({
      apiKey: "test-key",
      model: "anthropic/claude-3.5-sonnet",
      openai: fakeClient,
    }),
);
