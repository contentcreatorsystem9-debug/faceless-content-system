import type { Metadata, Viewport } from "next";
import { Archivo_Black, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { Header } from "@/components/site/Header";
import { Footer } from "@/components/site/Footer";
import { MotionProvider } from "@/components/site/motion";
import { siteName, siteUrl } from "@/lib/site/page-meta";

// Fonts are bundled by Next.js (no request to Google from the visitor's browser).
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta", display: "swap" });
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--font-archivo", display: "swap" });

const description = "Camera shy, no time to record, or no studio? Record one short clip once. Your AI twin makes videos of you every week, and you approve every one.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Twinly — Film once. Show up every week.", template: `%s — ${siteName}` },
  description,
  applicationName: siteName,
  icons: { icon: "/favicon.svg" },
  openGraph: { type: "website", siteName, title: "Twinly — Film once. Show up every week.", description, url: "/" },
  twitter: { card: "summary_large_image", title: "Twinly — Film once. Show up every week.", description },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${jakarta.variable} ${archivo.variable}`}>
      <body>
        <MotionProvider>
          <div className="relative min-h-screen bg-dots">
            <Header />
            <main>{children}</main>
            <Footer />
          </div>
        </MotionProvider>
      </body>
    </html>
  );
}
