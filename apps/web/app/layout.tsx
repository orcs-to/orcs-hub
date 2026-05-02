import type { ReactNode } from "react";

export const metadata = {
  title: "orcs",
  description: "missions in, receipts out",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
