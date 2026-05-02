import { describe, expect, it } from "vitest";
import { parseComposePs } from "./docker-cli.js";

describe("parseComposePs", () => {
  it("returns empty array for empty stdout", () => {
    expect(parseComposePs("")).toEqual([]);
  });

  it("parses ndjson output (modern compose)", () => {
    const out = [
      JSON.stringify({ Service: "postgres", State: "running", Health: "healthy" }),
      JSON.stringify({ Service: "api", State: "running", Health: "starting" }),
    ].join("\n");
    expect(parseComposePs(out)).toEqual([
      { service: "postgres", state: "running", health: "healthy" },
      { service: "api", state: "running", health: "starting" },
    ]);
  });

  it("parses array output (older compose)", () => {
    const out = JSON.stringify([
      { Service: "web", State: "exited" },
      { Service: "worker", State: "running", Health: "" },
    ]);
    expect(parseComposePs(out)).toEqual([
      { service: "web", state: "exited", health: null },
      { service: "worker", state: "running", health: null },
    ]);
  });
});
