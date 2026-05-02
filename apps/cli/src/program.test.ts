import { describe, expect, it } from "vitest";
import { buildProgram } from "./program.js";

describe("cli program", () => {
  it("exposes the orcs name and a version", () => {
    const program = buildProgram("9.9.9");
    expect(program.name()).toBe("orcs");
    expect(program.version()).toBe("9.9.9");
  });

  it("registers the summon command with the documented flags", () => {
    const program = buildProgram("0.0.0");
    const summon = program.commands.find((c) => c.name() === "summon");
    expect(summon).toBeDefined();
    const flags = summon?.options.map((o) => o.long);
    expect(flags).toEqual(expect.arrayContaining(["--yes", "--file", "--no-browser"]));
  });

  it("registers the down command with --volumes", () => {
    const program = buildProgram("0.0.0");
    const down = program.commands.find((c) => c.name() === "down");
    expect(down).toBeDefined();
    const flags = down?.options.map((o) => o.long);
    expect(flags).toEqual(expect.arrayContaining(["--file", "--volumes"]));
  });

  it("registers the status command", () => {
    const program = buildProgram("0.0.0");
    expect(program.commands.find((c) => c.name() === "status")).toBeDefined();
  });
});
