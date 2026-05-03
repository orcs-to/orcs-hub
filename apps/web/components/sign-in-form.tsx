"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { setSessionToken } from "../lib/session";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

/**
 * Email + password sign-in form, posting to the live api's mounted
 * Better Auth handler at `${NEXT_PUBLIC_API_URL}/api/auth/sign-in/email`.
 *
 * Better Auth responds 200 with a JSON body containing the session and
 * sets the HttpOnly `better-auth.session_token` cookie. We forward
 * `credentials: "include"` so the cookie sticks across origins.
 *
 * On success we mirror Better Auth's `token` (when surfaced in the
 * response body) to localStorage as a fallback transport for the
 * `Bearer` path; cookies are still authoritative.
 */
type SignInResponse = {
  readonly token?: string;
  readonly session?: { readonly token?: string };
};

export type SignInFormProps = {
  readonly next: string | null;
  /** Test seam — defaults to global `fetch`. */
  readonly fetchImpl?: typeof fetch;
  /** Test seam — defaults to `process.env["NEXT_PUBLIC_API_URL"]`. */
  readonly apiBaseUrl?: string;
};

export function SignInForm({ next, fetchImpl, apiBaseUrl }: SignInFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const baseUrl = apiBaseUrl ?? process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";
  const doFetch = fetchImpl ?? fetch;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await doFetch(`${baseUrl.replace(/\/$/, "")}/api/auth/sign-in/email`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        // Better Auth returns 401 for bad credentials; surface the body
        // text when present so the user sees something meaningful, but
        // fall back to a stable string the test suite can pin.
        const body = await response.text().catch(() => "");
        setError(body && body.length < 200 ? body : "Sign-in failed. Check your credentials.");
        setSubmitting(false);
        return;
      }
      const parsed = (await response.json().catch(() => null)) as SignInResponse | null;
      const token = parsed?.token ?? parsed?.session?.token ?? null;
      setSessionToken(token);
      router.push(next && next.length > 0 ? next : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3" noValidate>
      <label htmlFor="sign-in-email" className="block space-y-1">
        <span className="text-xs font-medium text-ink-700">Email</span>
        <Input
          id="sign-in-email"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={submitting}
          required
        />
      </label>
      <label htmlFor="sign-in-password" className="block space-y-1">
        <span className="text-xs font-medium text-ink-700">Password</span>
        <Input
          id="sign-in-password"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={submitting}
          required
        />
      </label>
      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? "Signing in..." : "Sign in"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-risk-high">
          {error}
        </p>
      ) : null}
    </form>
  );
}
