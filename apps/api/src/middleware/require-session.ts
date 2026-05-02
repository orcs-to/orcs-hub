import type { AuthProvider, Session } from "@orcs-to/auth";
import { tokenFromHeaders } from "@orcs-to/auth";
import { isErr } from "@orcs-to/core";
import type { MiddlewareHandler } from "hono";

/**
 * Hono context variables shared across middleware/route boundaries.
 * Routes mounted behind `requireSession` can `c.get("session")` and
 * receive a typed `Session`.
 */
export type ApiVariables = {
  readonly session: Session;
};

/**
 * Build a middleware that resolves the request's session via the given
 * `AuthProvider` and stashes the result on `c.var.session`. Requests
 * without a token, or with an unresolvable token, get a 401 with a
 * stable error code body. The middleware passes the request's
 * `AbortSignal` through so cancelled requests do not block on a slow
 * resolver.
 */
export const requireSession = (
  provider: AuthProvider,
): MiddlewareHandler<{
  Variables: ApiVariables;
}> => {
  return async (c, next) => {
    const headers = new Headers();
    c.req.raw.headers.forEach((value, key) => {
      headers.append(key, value);
    });
    const token = tokenFromHeaders(headers);
    if (!token) {
      return c.json({ error: "unauthenticated", reason: "missing-token" }, 401);
    }
    const result = await provider.resolveSession({
      token,
      signal: c.req.raw.signal,
    });
    if (isErr(result)) {
      return c.json({ error: "unauthenticated", reason: result.error }, 401);
    }
    c.set("session", result.value);
    await next();
    return;
  };
};
