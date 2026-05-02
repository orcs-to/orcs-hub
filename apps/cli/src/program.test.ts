import { describe, expect, it } from "vitest";
import { buildProgram } from "./program.js";

describe("cli program", () => {
  it("exposes the orcs name and a version", () => {
    const program = buildProgram("9.9.9");
    expect(program.name()).toBe("orcs");
    expect(program.version()).toBe("9.9.9");
  });

  it("registers the summon command", () => {
    const program = buildProgram("0.0.0");
    const names = program.commands.map((c) => c.name());
    expect(names).toContain("summon");
  });
});
