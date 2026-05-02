import {
  type AuthProvider,
  type Membership,
  NoopAuthProvider,
  type ResolveSessionFailure,
  type Result,
  type Session,
  type SessionToken,
  type UserId,
  ok,
  orgId,
  userId,
} from "@orcs-to/core";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

class FixedSessionAuthProvider implements AuthProvider {
  readonly #session: Session;
  constructor(session: Session) {
    this.#session = session;
  }
  async resolveSession(_input: {
    readonly token: SessionToken;
    readonly signal?: AbortSignal;
  }): Promise<Result<Session, ResolveSessionFailure>> {
    return ok(this.#session);
  }
  async listMemberships(_input: {
    readonly userId: UserId;
    readonly signal?: AbortSignal;
  }): Promise<readonly Membership[]> {
    return [];
  }
  async hasPermission(_input: {
    readonly userId: UserId;
    readonly orgId: ReturnType<typeof orgId>;
    readonly action: string;
    readonly resource: string;
    readonly signal?: AbortSignal;
  }): Promise<boolean> {
    return true;
  }
}

describe("api", () => {
  it("GET /health returns ok", async () => {
    const app = buildApp({ authProvider: new NoopAuthProvider() });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("GET /me returns 401 when no session token is present", async () => {
    const app = buildApp({ authProvider: new NoopAuthProvider() });
    const res = await app.request("/me");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string; reason: string };
    expect(body.error).toBe("unauthenticated");
    expect(body.reason).toBe("missing-token");
  });

  it("GET /me returns 401 when the AuthProvider rejects the token", async () => {
    const app = buildApp({ authProvider: new NoopAuthProvider() });
    const res = await app.request("/me", {
      headers: { authorization: "Bearer fake-token" },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string; reason: string };
    expect(body.error).toBe("unauthenticated");
    expect(body.reason).toBe("invalid");
  });

  it("GET /me returns 200 with session payload when AuthProvider accepts the token", async () => {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const fixed = new FixedSessionAuthProvider({
      userId: userId("usr_test"),
      orgId: orgId("org_test"),
      expiresAt,
    });
    const app = buildApp({ authProvider: fixed });
    const res = await app.request("/me", {
      headers: { authorization: "Bearer real-token" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      userId: string;
      orgId: string;
      expiresAt: string;
    };
    expect(body.userId).toBe("usr_test");
    expect(body.orgId).toBe("org_test");
    expect(body.expiresAt).toBe(expiresAt.toISOString());
  });
});
