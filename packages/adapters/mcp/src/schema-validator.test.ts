import { describe, expect, it } from "vitest";
import { SchemaValidator } from "./schema-validator.js";

const objSchema = JSON.stringify({
  type: "object",
  properties: {
    message: { type: "string" },
    count: { type: "integer" },
  },
  required: ["message"],
});

describe("SchemaValidator", () => {
  it("returns null on a valid input", () => {
    const v = new SchemaValidator();
    const err = v.validate({
      toolId: "t1",
      schemaJson: objSchema,
      fingerprint: "v1",
      value: { message: "hi", count: 3 },
    });
    expect(err).toBeNull();
  });

  it("returns an error path when a required field is missing", () => {
    const v = new SchemaValidator();
    const err = v.validate({
      toolId: "t1",
      schemaJson: objSchema,
      fingerprint: "v1",
      value: { count: 1 },
    });
    expect(err).not.toBeNull();
    expect(err).toMatch(/message/);
  });

  it("returns an error when the type is wrong", () => {
    const v = new SchemaValidator();
    const err = v.validate({
      toolId: "t1",
      schemaJson: objSchema,
      fingerprint: "v1",
      value: { message: 5 },
    });
    expect(err).not.toBeNull();
    expect(err).toMatch(/string/);
  });

  it("rejects malformed JSON schema string with a friendly message", () => {
    const v = new SchemaValidator();
    const err = v.validate({
      toolId: "t1",
      schemaJson: "{not json}",
      fingerprint: "v1",
      value: {},
    });
    expect(err).toMatch(/not valid JSON/);
  });

  it("re-compiles when fingerprint changes", () => {
    const v = new SchemaValidator();
    const e1 = v.validate({
      toolId: "t1",
      schemaJson: JSON.stringify({ type: "object", required: ["a"] }),
      fingerprint: "v1",
      value: { a: 1 },
    });
    expect(e1).toBeNull();
    const e2 = v.validate({
      toolId: "t1",
      schemaJson: JSON.stringify({ type: "object", required: ["b"] }),
      fingerprint: "v2",
      value: { a: 1 },
    });
    expect(e2).not.toBeNull();
    expect(e2).toMatch(/b/);
  });
});
