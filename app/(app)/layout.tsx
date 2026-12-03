import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { EARLY_THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Creator Tool",
  description: "Finished, quality-checked reels every week, without filming every week.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The early script may set data-admin-theme / .dark before React loads (saved dark choice).
    <html lang="en" data-admin-theme="light" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_THEME_SCRIPT }} />
      </head>
      <body className="bg-background text-foreground flex min-h-full flex-col">{children}</body>
    </html>
  );
}
