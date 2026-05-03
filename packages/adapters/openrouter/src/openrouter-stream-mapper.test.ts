import type { AgentEvent } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import type { OpenAIChatStreamChunk } from "./config.js";
import { mapOpenRouterStreamToAgentEvents } from "./openrouter-stream-mapper.js";

const collect = async (source: AsyncIterable<AgentEvent>): Promise<ReadonlyArray<AgentEvent>> => {
  const out: AgentEvent[] = [];
  for await (const e of source) out.push(e);
  return out;
};

const streamOf = (
  chunks: ReadonlyArray<OpenAIChatStreamChunk>,
): AsyncIterable<OpenAIChatStreamChunk> => {
  return (async function* () {
    for (const c of chunks) yield c;
  })();
};

const fixedNow = (): Date => new Date(0);

describe("mapOpenRouterStreamToAgentEvents", () => {
  it("emits a `completed` with the buffered content when finish_reason arrives", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([
          { choices: [{ index: 0, delta: { content: "Hello " }, finish_reason: null }] },
          { choices: [{ index: 0, delta: { content: "world" }, finish_reason: null }] },
          { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        ]),
        { now: fixedNow },
      ),
    );
    expect(events).toHaveLength(1);
    const last = events[0];
    expect(last?.kind).toBe("completed");
    if (last?.kind === "completed") {
      expect(last.finalAnswer).toBe("Hello world");
    }
  });

  it("emits `thought` events for OpenRouter `delta.reasoning` chunks", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([
          {
            choices: [{ index: 0, delta: { reasoning: "Thinking step 1." }, finish_reason: null }],
          },
          {
            choices: [{ index: 0, delta: { reasoning: " Thinking step 2." }, finish_reason: null }],
          },
          { choices: [{ index: 0, delta: { content: "Answer." }, finish_reason: null }] },
          { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        ]),
        { now: fixedNow },
      ),
    );
    const kinds = events.map((e) => e.kind);
    expect(kinds).toEqual(["thought", "thought", "completed"]);
    const t0 = events[0];
    if (t0?.kind === "thought") expect(t0.text).toBe("Thinking step 1.");
    const t1 = events[1];
    if (t1?.kind === "thought") expect(t1.text).toBe(" Thinking step 2.");
    const c = events[2];
    if (c?.kind === "completed") expect(c.finalAnswer).toBe("Answer.");
  });

  it("emits `thought` events for the legacy `delta.reasoning_content` field", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([
          {
            choices: [
              { index: 0, delta: { reasoning_content: "legacy reasoning" }, finish_reason: null },
            ],
          },
          { choices: [{ index: 0, delta: { content: "x" }, finish_reason: "stop" }] },
        ]),
        { now: fixedNow },
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["thought", "completed"]);
    const t = events[0];
    if (t?.kind === "thought") expect(t.text).toBe("legacy reasoning");
  });

  it("accumulates streamed tool_call deltas and emits one `tool-call` per index", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([
          {
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    { index: 0, id: "call_abc", type: "function", function: { name: "Bash" } },
                  ],
                },
                finish_reason: null,
              },
            ],
          },
          {
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [{ index: 0, function: { arguments: '{"command":"' } }],
                },
                finish_reason: null,
              },
            ],
          },
          {
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [{ index: 0, function: { arguments: 'echo hi"}' } }],
                },
                finish_reason: null,
              },
            ],
          },
          { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] },
        ]),
        { now: fixedNow },
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["tool-call", "completed"]);
    const tc = events[0];
    if (tc?.kind === "tool-call") {
      expect(tc.toolId).toBe("claude:Bash:call_abc");
      expect(tc.input).toEqual({ command: "echo hi" });
    }
  });

  it("yields `failed` when the underlying stream throws", async () => {
    const broken = (async function* () {
      yield { choices: [{ index: 0, delta: { content: "p" }, finish_reason: null }] };
      throw new Error("network exploded");
    })();
    const events = await collect(mapOpenRouterStreamToAgentEvents(broken, { now: fixedNow }));
    expect(events).toHaveLength(1);
    const f = events[0];
    expect(f?.kind).toBe("failed");
    if (f?.kind === "failed") {
      expect(f.error.message).toBe("network exploded");
    }
  });

  it("yields a synthetic `failed` when the stream ends without finish_reason", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([{ choices: [{ index: 0, delta: { content: "p" }, finish_reason: null }] }]),
        { now: fixedNow },
      ),
    );
    expect(events).toHaveLength(1);
    const f = events[0];
    expect(f?.kind).toBe("failed");
    if (f?.kind === "failed") {
      expect(f.error.code).toBe("no-result");
    }
  });

  it("preserves malformed JSON tool args as a raw string instead of throwing", async () => {
    const events = await collect(
      mapOpenRouterStreamToAgentEvents(
        streamOf([
          {
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_x",
                      function: { name: "Bash", arguments: "not-json" },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          },
          { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] },
        ]),
        { now: fixedNow },
      ),
    );
    const tc = events[0];
    if (tc?.kind === "tool-call") {
      expect(tc.input).toBe("not-json");
    }
  });
});
