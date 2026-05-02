import { runAgentAdapterContract } from "@orcs-to/core";
import { ClaudeCodeAgentAdapter } from "./claude-code-agent-adapter.js";
import type { ClaudeAgentSdk, SdkMessage } from "./config.js";

/**
 * In-process fake SDK that yields a single text + result stream. Lets
 * the contract suite exercise the adapter without hitting the real
 * Claude Agent SDK or holding an `ANTHROPIC_API_KEY`.
 */
const fakeSdk: ClaudeAgentSdk = {
  query: ({ prompt }) => {
    const messages: ReadonlyArray<SdkMessage> = [
      {
        type: "assistant",
        message: {
          content: [{ type: "text", text: `Working on: ${prompt.slice(0, 32)}` }],
        },
      },
      {
        type: "result",
        subtype: "success",
        result: "OK",
      },
    ];
    return (async function* () {
      for (const m of messages) yield m;
    })();
  },
};

runAgentAdapterContract(() => new ClaudeCodeAgentAdapter({ sdk: fakeSdk }));
