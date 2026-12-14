import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Marketly — shop every category", template: "%s · Marketly" },
  description: "A multi-category marketplace with verified sellers.",
};
export const viewport: Viewport = { themeColor: "#c8102e" };

// Every request is rendered fresh: the CSP nonce and the cart are per visitor.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
