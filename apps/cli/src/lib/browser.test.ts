import { describe, expect, it } from "vitest";
import { isBrowserDisabled, openInBrowser } from "./browser.js";

describe("isBrowserDisabled", () => {
  it("is disabled when CI is set", () => {
    expect(isBrowserDisabled({ CI: "1" })).toBe(true);
  });

  it("is disabled when NO_BROWSER is set", () => {
    expect(isBrowserDisabled({ NO_BROWSER: "1" })).toBe(true);
  });

  it("is enabled in a clean env", () => {
    expect(isBrowserDisabled({})).toBe(false);
  });
});

describe("openInBrowser", () => {
  it("returns 'skipped' when disabled and never tries to spawn", async () => {
    const result = await openInBrowser("http://localhost:3000", { CI: "1" });
    expect(result).toBe("skipped");
  });
});
