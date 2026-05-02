/**
 * Token transport helpers.
 *
 * The `AuthProvider.resolveSession` interface receives a raw
 * `SessionToken` string. Better Auth's runtime API takes a `Headers`
 * object (cookies + bearer auth). These helpers bridge the two.
 *
 * The cookie name follows Better Auth's default
 * (`better-auth.session_token`). When the cookie prefix is changed via
 * Better Auth options, the constant here must move with it — the test
 * suite catches drift.
 */
export const SESSION_COOKIE_NAME = "better-auth.session_token";

/**
 * Build a `Headers` object that Better Auth can consume from a raw
 * session token. Used by middleware that has parsed the token off an
 * `Authorization` header but needs to call Better Auth's API which
 * expects cookie-shaped input.
 */
export const headersFromToken = (token: string): Headers => {
  const headers = new Headers();
  headers.set("cookie", `${SESSION_COOKIE_NAME}=${token}`);
  return headers;
};

/**
 * Extract the Better Auth session token from a `Headers` object.
 * Looks at cookies first, then `Authorization: Bearer <token>`.
 * Returns `null` if no token is present.
 */
export const tokenFromHeaders = (headers: Headers): string | null => {
  const cookie = headers.get("cookie");
  if (cookie) {
    const match = cookie.match(
      new RegExp(`(?:^|; )${SESSION_COOKIE_NAME.replace(/\./g, "\\.")}=([^;]+)`),
    );
    if (match?.[1]) {
      // Better Auth signs cookies as `<token>.<signature>`; passing the
      // whole signed value back via `headersFromToken` round-trips
      // correctly.
      return decodeURIComponent(match[1]);
    }
  }
  const auth = headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice("Bearer ".length).trim();
  }
  return null;
};
