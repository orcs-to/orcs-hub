"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSessionToken } from "../lib/session";
import { Button } from "./ui/button";

/**
 * Tiny client component mounted in the global header. POSTs to the
 * mounted Better Auth handler at
 * `${NEXT_PUBLIC_API_URL}/api/auth/sign-out` with `credentials: "include"`
 * so the api can clear the HttpOnly cookie. We also drop the
 * localStorage fallback token client-side, then redirect to `/sign-in`.
 *
 * The button is render-cheap and only visible inside the app shell —
 * the auth route group has its own layout that omits this header.
 */
export type SignOutButtonProps = {
  /** Test seam — defaults to global `fetch`. */
  readonly fetchImpl?: typeof fetch;
  /** Test seam — defaults to `process.env["NEXT_PUBLIC_API_URL"]`. */
  readonly apiBaseUrl?: string;
};

export function SignOutButton({ fetchImpl, apiBaseUrl }: SignOutButtonProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const baseUrl = apiBaseUrl ?? process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";
  const doFetch = fetchImpl ?? fetch;

  async function onClick() {
    setPending(true);
    try {
      await doFetch(`${baseUrl.replace(/\/$/, "")}/api/auth/sign-out`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {
        // Best-effort: even if the server roundtrip fails the local
        // state is wiped and the next request will 401.
      });
    } finally {
      setSessionToken(null);
      setPending(false);
      router.push("/sign-in");
      router.refresh();
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      disabled={pending}
      aria-label="Sign out"
    >
      {pending ? "Signing out..." : "Sign out"}
    </Button>
  );
}
