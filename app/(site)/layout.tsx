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

const description = "A done-for-you video service for doctors, real estate agents, coaches and other experts. Record one short clip once; our team makes and edits your videos every day, and you approve every one.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Twinly — Get your videos every day anyway", template: `%s — ${siteName}` },
  description,
  applicationName: siteName,
  icons: { icon: "/favicon.svg" },
  openGraph: { type: "website", siteName, title: "Twinly — Camera shy? Get your videos every day anyway.", description, url: "/" },
  twitter: { card: "summary_large_image", title: "Twinly — Camera shy? Get your videos every day anyway.", description },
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
