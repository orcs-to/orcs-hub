"use client";

import { useEffect } from "react";

/**
 * Global error boundary. Next.js renders this when a Server Component
 * (or nested client component) throws — including failed `apiClient()`
 * calls when the API is down or returns 401/5xx. Must be a Client
 * Component per Next.js convention.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface the failure to the dev console so a developer running
    // `pnpm dev` sees it without opening React devtools.
    console.error("[orcs:web] route error", error);
  }, [error]);

  return (
    <div className="space-y-3" role="alert">
      <h1 className="font-mono text-lg font-semibold text-risk-high">Something went wrong.</h1>
      <p className="text-sm text-ink-700">
        The control plane could not load this view. Check the API is reachable and you are signed
        in, then retry.
      </p>
      <pre className="overflow-x-auto rounded bg-ink-50 p-3 text-xs text-ink-700">
        {error.message}
      </pre>
      <button
        type="button"
        onClick={reset}
        className="rounded border border-ink-300 bg-white px-3 py-1.5 text-sm font-medium text-ink-700 hover:bg-ink-50"
      >
        Retry
      </button>
    </div>
  );
}
