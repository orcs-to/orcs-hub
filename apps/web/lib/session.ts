/**
 * Session-token plumbing for the browser. v0 reads the token from
 * `window.localStorage` under a stable key. A future auth track wires
 * Better Auth and replaces the body of `getSessionToken()` — every
 * other call site stays untouched.
 *
 * On the server (Server Component render, Node test) `window` is
 * undefined; we return `null` so the API call surfaces a 401 the UI
 * can render via `error.tsx`.
 */
export const SESSION_TOKEN_STORAGE_KEY = "orcs.sessionToken";

export function getSessionToken(): string | null {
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
