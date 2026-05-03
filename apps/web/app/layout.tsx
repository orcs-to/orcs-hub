import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "../components/sign-out-button";
import { strings } from "../lib/strings";
import "./globals.css";

export const metadata = {
  title: "orcs",
  description: strings.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ink-50">
        <header className="border-b border-ink-200 bg-white">
          <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5">
            <Link
              href="/"
              className="font-mono text-sm font-semibold text-ink-800 hover:text-ink-600"
            >
              {strings.brand}
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/" className="topnav-link">
                {strings.nav.command}
              </Link>
              <Link href="/missions" className="topnav-link">
                {strings.nav.missions}
              </Link>
              <Link href="/clans" className="topnav-link">
                {strings.nav.clans}
              </Link>
              <Link href="/receipts" className="topnav-link">
                {strings.nav.receipts}
              </Link>
              <span className="ml-2 border-l border-ink-200 pl-2">
                <SignOutButton />
              </span>
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
