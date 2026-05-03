import { describe, expect, it, vi } from "vitest";
import { bootstrapDefaultUser, generatePassword } from "./bootstrap-user.js";

describe("generatePassword", () => {
  it("returns a base64url-safe string of the requested length", () => {
    const pw = generatePassword(16);
    expect(pw).toHaveLength(16);
    expect(pw).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("produces a different value on each call", () => {
    expect(generatePassword(16)).not.toBe(generatePassword(16));
  });
});

describe("bootstrapDefaultUser", () => {
  const baseInput = {
    apiBaseUrl: "http://localhost:3001",
    email: "demo@orcs.to",
    name: "demo",
  };

  it("returns the generated password on a fresh signup (HTTP 200)", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("{}", { status: 200 }),
    ) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.email).toBe("demo@orcs.to");
      expect(result.value.password).toMatch(/^[A-Za-z0-9_-]{16}$/);
      expect(result.value.alreadyExisted).toBe(false);
    }
  });

  it("treats Better Auth USER_ALREADY_EXISTS (HTTP 400) as success", async () => {
    const body = JSON.stringify({ code: "USER_ALREADY_EXISTS", message: "User already exists" });
    const fetchImpl = vi.fn(
      async () => new Response(body, { status: 400 }),
    ) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.alreadyExisted).toBe(true);
      expect(result.value.password).toBe("<unchanged-from-previous-run>");
    }
  });

  it("treats HTTP 422 with `already exists` body as success", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ message: "user already exists" }), { status: 422 }),
    ) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.alreadyExisted).toBe(true);
    }
  });

  it("treats HTTP 409 conflict as success", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("conflict", { status: 409 }),
    ) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(true);
  });

  it("returns a signup-http-error for an unrelated 4xx", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ message: "bad password" }), { status: 400 }),
    ) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("signup-http-error");
      if (result.error.kind === "signup-http-error") {
        expect(result.error.status).toBe(400);
      }
    }
  });

  it("returns a network-error when fetch throws", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    const result = await bootstrapDefaultUser({ ...baseInput, fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("signup-network-error");
    }
  });

  it("strips trailing slashes from the api base url", async () => {
    const fetchImpl = vi.fn(async (url) => {
      expect(String(url)).toBe("http://localhost:3001/api/auth/sign-up/email");
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await bootstrapDefaultUser({ ...baseInput, apiBaseUrl: "http://localhost:3001/", fetchImpl });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
