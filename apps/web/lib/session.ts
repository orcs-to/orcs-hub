/**
 * Session-token plumbing for the browser. The api issues a Better Auth
 * session via an HttpOnly cookie (`better-auth.session_token`); the cookie
 * is the source of truth for authenticated requests because `fetch` from
 * the same origin (or `credentials: "include"` cross-origin) carries it
 * automatically. `getSessionToken()` reads the same name from
 * `document.cookie` so older callers that manually attach `Authorization:
 * Bearer <token>` continue to work after the cookie-first migration.
 *
 * `localStorage` remains the fallback transport so headless test rigs and
 * the legacy in-page bootstrap flow can stash a token without going
 * through the cookie path.
 *
 * On the server (Server Component render, Node test) `document` is
 * undefined; we return `null` so the API call surfaces a 401 the UI
 * can render via `error.tsx`.
 *
 * NOTE: the cookie name MUST stay in sync with `SESSION_COOKIE_NAME`
 * exported from `@orcs-to/auth/token.ts`. We re-declare the constant
 * here because importing from `@orcs-to/auth` would pull Drizzle into
 * the browser bundle.
 */
export const SESSION_TOKEN_STORAGE_KEY = "orcs.sessionToken";
export const SESSION_TOKEN_COOKIE_NAME = "better-auth.session_token";

const cookieRegex = (name: string): RegExp =>
  new RegExp(`(?:^|; )${name.replace(/\./g, "\\.")}=([^;]+)`);

const readCookie = (name: string): string | null => {
  if (typeof document === "undefined") return null;
  const raw = document.cookie;
  if (!raw) return null;
  const match = raw.match(cookieRegex(name));
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
};

export function getSessionToken(): string | null {
  const cookieToken = readCookie(SESSION_TOKEN_COOKIE_NAME);
  if (cookieToken !== null && cookieToken.length > 0) {
    return cookieToken;
  }
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token === null) {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // localStorage can throw in private-browsing modes; swallow because
    // the auth flow has its own retry.
  }
}
