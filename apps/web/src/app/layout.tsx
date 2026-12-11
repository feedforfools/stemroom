import type { Metadata } from "next";
import { en } from "@/i18n/en";
import "./globals.css";

export const metadata: Metadata = {
  title: en.appName,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
