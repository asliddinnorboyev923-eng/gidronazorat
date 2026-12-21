import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: { default: "GidroNazorat", template: "%s · GidroNazorat" },
  description: "Gidroelektrostansiya uchun yagona raqamli boshqaruv platformasi",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f6f7f9" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // CSP nonce har bir so'rovda yangi — sahifalar dinamik render qilinadi.
  await headers();
  return (
    <html lang="uz">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
