import type { Metadata, Viewport } from "next";
import { Inter, Khand, Mukta } from "next/font/google";
import { headers } from "next/headers";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Both families cover Devanagari. next/font self-hosts them at build time.
const khand = Khand({
  variable: "--font-khand",
  subsets: ["latin", "devanagari"],
  weight: ["500", "600", "700"],
  display: "swap",
});

// Inter for the interface (Latin). It has no Devanagari, so Mukta follows it in the stack.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const mukta = Mukta({
  variable: "--font-mukta",
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Marquee",
  description: "YouTube titles, a description and hashtags for your next song or short film.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Set by proxy.ts for each request; lets the inline theme script pass the CSP.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" data-theme="premiere" className={`${inter.variable} ${khand.variable} ${mukta.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies the saved or system theme before first paint. Fixed string, no user input. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
