import type { AgentEvent } from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import type { SdkMessage } from "./config.js";
import { mapSdkEventsToAgentEvents } from "./event-mapper.js";

const FIXED = new Date(1700000000000);
const opts = { now: () => FIXED };

const fromArray = async function* (msgs: ReadonlyArray<SdkMessage>): AsyncIterable<SdkMessage> {
  for (const m of msgs) yield m;
};

const collect = async (source: AsyncIterable<AgentEvent>): Promise<ReadonlyArray<AgentEvent>> => {
  const out: AgentEvent[] = [];
  for await (const e of source) out.push(e);
  return out;
};

describe("mapSdkEventsToAgentEvents", () => {
  it("maps a single text + result success to thought + completed", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "assistant",
            message: { content: [{ type: "text", text: "Hi there." }] },
          },
          { type: "result", subtype: "success", result: "Hi there." },
        ]),
        opts,
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["thought", "completed"]);
    const thought = events[0];
    if (thought?.kind === "thought") {
      expect(thought.text).toBe("Hi there.");
    }
    const done = events[1];
    if (done?.kind === "completed") {
      expect(done.finalAnswer).toBe("Hi there.");
    }
  });

  it("maps thinking blocks to thoughts", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "assistant",
            message: {
              content: [
                { type: "thinking", thinking: "let me think..." },
                { type: "text", text: "ok" },
              ],
            },
          },
          { type: "result", subtype: "success", result: "ok" },
        ]),
        opts,
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["thought", "thought", "completed"]);
  });

  it("maps redacted thinking to a placeholder thought", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "assistant",
            message: { content: [{ type: "redacted_thinking", data: "abc" }] },
          },
          { type: "result", subtype: "success", result: "" },
        ]),
        opts,
      ),
    );
    const first = events[0];
    expect(first?.kind).toBe("thought");
    if (first?.kind === "thought") {
      expect(first.text).toBe("[redacted thinking]");
    }
  });

  it("maps tool_use + tool_result to tool-call + tool-result with matching synthetic id", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "assistant",
            message: {
              content: [
                {
                  type: "tool_use",
                  id: "toolu_abc",
                  name: "Bash",
                  input: { command: "ls" },
                },
              ],
            },
          },
          {
            type: "user",
            message: {
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "toolu_abc",
                  content: "file1\nfile2",
                },
              ],
            },
          },
          { type: "result", subtype: "success", result: "done" },
        ]),
        opts,
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["tool-call", "tool-result", "completed"]);
    const call = events[0];
    const result = events[1];
    if (call?.kind === "tool-call" && result?.kind === "tool-result") {
      expect(call.toolId).toBe("claude:Bash:toolu_abc");
      expect(result.toolId).toBe("claude:unknown:toolu_abc");
      expect(call.input).toEqual({ command: "ls" });
      expect(result.output).toBe("file1\nfile2");
    }
  });

  it("maps result error to failed", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "result",
            subtype: "error_max_turns",
            errors: ["Reached max_turns=10"],
          },
        ]),
        opts,
      ),
    );
    expect(events).toHaveLength(1);
    const failed = events[0];
    expect(failed?.kind).toBe("failed");
    if (failed?.kind === "failed") {
      expect(failed.error.code).toBe("error_max_turns");
      expect(failed.error.message).toBe("Reached max_turns=10");
    }
  });

  it("yields a synthetic failed when stream ends without a result", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([{ type: "assistant", message: { content: [{ type: "text", text: "x" }] } }]),
        opts,
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["thought", "failed"]);
    const failed = events[1];
    if (failed?.kind === "failed") {
      expect(failed.error.code).toBe("no-result");
    }
  });

  it("yields a failed when the underlying iterator throws", async () => {
    const exploding: AsyncIterable<SdkMessage> = (async function* () {
      yield { type: "assistant", message: { content: [{ type: "text", text: "x" }] } };
      throw new Error("transport closed");
    })();

    const events = await collect(mapSdkEventsToAgentEvents(exploding, opts));
    expect(events.map((e) => e.kind)).toEqual(["thought", "failed"]);
    const failed = events[1];
    if (failed?.kind === "failed") {
      expect(failed.error.message).toBe("transport closed");
    }
  });

  it("ignores system / status messages", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          { type: "system", subtype: "init" },
          { type: "status" },
          { type: "result", subtype: "success", result: "done" },
        ]),
        opts,
      ),
    );
    expect(events.map((e) => e.kind)).toEqual(["completed"]);
  });

  it("renders unknown content blocks as placeholder thoughts", async () => {
    const events = await collect(
      mapSdkEventsToAgentEvents(
        fromArray([
          {
            type: "assistant",
            message: {
              content: [{ type: "web_search_tool_result", data: "..." }],
            },
          },
          { type: "result", subtype: "success", result: "x" },
        ]),
        opts,
      ),
    );
    const placeholder = events.find((e) => e.kind === "thought");
    expect(placeholder?.kind).toBe("thought");
    if (placeholder?.kind === "thought") {
      expect(placeholder.text).toBe("[web_search_tool_result]");
    }
  });
});
