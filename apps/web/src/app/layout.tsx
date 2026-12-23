import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { en } from "@/i18n/en";
import { themeScript } from "@/features/theme/script";
import "./globals.css";
import "./screens.css";

// Self-hosted by Next at build time: no request to Google from the browser.
const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: en.appName,
};

export const viewport: Viewport = {
  themeColor: "#101010",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark h-full antialiased ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
