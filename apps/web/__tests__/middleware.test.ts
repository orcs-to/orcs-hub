import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { SESSION_TOKEN_COOKIE_NAME } from "../lib/session";
import { middleware } from "../middleware";

const buildRequest = (
  pathname: string,
  options?: { readonly cookieToken?: string; readonly search?: string },
): NextRequest => {
  const url = `http://localhost:3000${pathname}${options?.search ?? ""}`;
  const headers = new Headers();
  if (options?.cookieToken) {
    headers.set("cookie", `${SESSION_TOKEN_COOKIE_NAME}=${options.cookieToken}`);
  }
  return new NextRequest(url, { headers });
};

describe("middleware", () => {
  it("redirects an unauthenticated app request to /sign-in with the next param", () => {
    const response = middleware(buildRequest("/missions"));
    expect(response.status).toBe(307);
    const location = response.headers.get("location") ?? "";
    expect(location).toContain("/sign-in");
    expect(location).toContain(`next=${encodeURIComponent("/missions")}`);
  });

  it("preserves the search string in the next param", () => {
    const response = middleware(buildRequest("/missions", { search: "?status=running" }));
    const location = response.headers.get("location") ?? "";
    expect(location).toContain(encodeURIComponent("/missions?status=running"));
  });

  it("does not redirect when the Better Auth cookie is present", () => {
    const response = middleware(buildRequest("/missions", { cookieToken: "tok-1" }));
    // `NextResponse.next()` keeps the original status (200) and does
    // not set a `location` header.
    expect(response.headers.get("location")).toBeNull();
  });

  it("skips the /sign-in route itself", () => {
    const response = middleware(buildRequest("/sign-in"));
    expect(response.headers.get("location")).toBeNull();
  });

  it("skips paths with a file extension", () => {
    const response = middleware(buildRequest("/favicon.ico"));
    expect(response.headers.get("location")).toBeNull();
  });

  it("skips /_next internals", () => {
    const response = middleware(buildRequest("/_next/static/foo.js"));
    expect(response.headers.get("location")).toBeNull();
  });
});
