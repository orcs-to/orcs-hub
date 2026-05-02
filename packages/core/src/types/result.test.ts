import { describe, expect, expectTypeOf, it } from "vitest";
import { type Result, err, isErr, isOk, mapErr, mapOk, ok, unwrap } from "./result.js";

describe("Result", () => {
  it("ok wraps a value", () => {
    const r = ok(42);
    expect(r).toEqual({ ok: true, value: 42 });
  });

  it("err wraps an error", () => {
    const r = err("nope");
    expect(r).toEqual({ ok: false, error: "nope" });
  });

  it("isOk narrows to the success branch", () => {
    const r: Result<number, string> = ok(1);
    if (isOk(r)) {
      expectTypeOf(r.value).toEqualTypeOf<number>();
      expect(r.value).toBe(1);
    } else {
      throw new Error("isOk should have narrowed");
    }
  });

  it("isErr narrows to the failure branch", () => {
    const r: Result<number, string> = err("bad");
    if (isErr(r)) {
      expectTypeOf(r.error).toEqualTypeOf<string>();
      expect(r.error).toBe("bad");
    } else {
      throw new Error("isErr should have narrowed");
    }
  });

  it("unwrap returns value on ok", () => {
    expect(unwrap(ok(7))).toBe(7);
  });

  it("unwrap throws on err", () => {
    expect(() => unwrap(err(new Error("boom")))).toThrow("boom");
  });

  it("unwrap wraps non-Error errors", () => {
    expect(() => unwrap(err("string-error"))).toThrow("string-error");
  });

  it("mapOk transforms success branch", () => {
    const r = mapOk(ok(2), (n) => n * 3);
    expect(r).toEqual({ ok: true, value: 6 });
  });

  it("mapOk leaves err branch untouched", () => {
    const r: Result<number, string> = err("e");
    const mapped = mapOk(r, (n) => n * 3);
    expect(mapped).toEqual({ ok: false, error: "e" });
  });

  it("mapErr transforms error branch", () => {
    const r: Result<number, string> = err("nope");
    const mapped = mapErr(r, (e) => e.length);
    expect(mapped).toEqual({ ok: false, error: 4 });
  });
});
