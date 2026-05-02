/**
 * Global loading boundary. Next.js shows this while a Server Component
 * route segment suspends — including waiting for `apiClient()` calls.
 * Bare-bones for v0; a future track wires per-view skeletons.
 */
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-5 w-48 animate-pulse rounded bg-ink-200" />
      <div className="h-32 w-full animate-pulse rounded bg-ink-100" />
      <p className="text-xs text-ink-500">Loading…</p>
    </div>
  );
}
