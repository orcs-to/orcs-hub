import { type NextRequest, NextResponse } from "next/server";

const SESSION_TOKEN_COOKIE_NAME = "better-auth.session_token";

/**
 * Edge middleware that gates the entire app on the presence of the
 * Better Auth session cookie. Unauthenticated visitors are redirected
 * to `/sign-in?next=<encoded-original-path>` so the form can bounce
 * them back after sign-in.
 *
 * Scope rules:
 *   - skip the auth route group itself (`/sign-in`, future `/sign-up`)
 *   - skip Next internals (`/_next/*`, `/api/*` — there are none in
 *     this app today, but reserve the prefix)
 *   - skip any path with a file extension (`.svg`, `.png`, `favicon.ico`)
 *
 * The cookie check is presence-only: an expired or tampered token will
 * still reach the api which returns 401, and `error.tsx` renders the
 * stable "session expired" message. A follow-up track wires real
 * `getSession` validation on the edge.
 */

const SKIP_PREFIXES = ["/_next", "/api", "/sign-in"] as const;

const shouldSkip = (pathname: string): boolean => {
  for (const prefix of SKIP_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  // Asset paths like `/favicon.ico`, `/images/foo.png` — anything with
  // a dot in the last segment.
  const lastSegment = pathname.split("/").pop() ?? "";
  if (lastSegment.includes(".")) {
    return true;
  }
  return false;
};

export const middleware = (request: NextRequest): NextResponse => {
  const { pathname, search } = request.nextUrl;
  if (shouldSkip(pathname)) {
    return NextResponse.next();
  }
  // Skip auth gate when no API is running (mock mode / local dev tour)
  if (process.env["NEXT_PUBLIC_USE_MOCK_API"] === "1") {
    return NextResponse.next();
  }
  const token = request.cookies.get(SESSION_TOKEN_COOKIE_NAME)?.value;
  if (token && token.length > 0) {
    return NextResponse.next();
  }
  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
  return NextResponse.redirect(url);
};

export const config = {
  // Match every path except the ones the function further filters out.
  // Keeping this broad and filtering in code lets us iterate on the
  // skip rules without re-deploying middleware-config changes.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
