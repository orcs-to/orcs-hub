import type { ReactNode } from "react";

/**
 * Layout for the `(auth)` route group. The auth screens deliberately
 * skip the main app's top nav: an unauthenticated visitor has nowhere
 * to navigate to. We render a centered single-column shell with the
 * brand mark above whatever form the route owns.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-sm flex-col items-stretch justify-center gap-6">
      <header className="text-center">
        <p className="font-mono text-sm font-semibold text-ink-800">orcs</p>
        <p className="text-xs text-ink-500">missions in. receipts out.</p>
      </header>
      <section className="rounded border border-ink-200 bg-white p-6 shadow-sm">{children}</section>
    </div>
  );
}
