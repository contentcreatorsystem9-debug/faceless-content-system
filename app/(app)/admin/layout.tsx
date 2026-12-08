import Link from "next/link";
import type { Metadata } from "next";
import { Plus, Sparkles } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import { SidebarToggle } from "@/components/sidebar-toggle";
import { SignOutButton } from "@/components/sign-out-button";
import { isLocalAuthBypassEnabled, isMockAllowedInProduction, mocksOnInProduction } from "@/lib/config";
import { emailTestInbox } from "@/lib/resend";

export const metadata: Metadata = {
  title: "Admin · Creator Tool",
  robots: { index: false, follow: false },
};

// Admin shell. Access is checked inside each page (see components/admin/admin-page.tsx)
// and, as a first quick check, in proxy.ts.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="admin-shell admin-layout flex min-h-screen flex-1 flex-col md:flex-row">
      <aside className="admin-sidebar sidebar-panel border-border w-full shrink-0 border-b md:sticky md:top-0 md:flex md:h-screen md:w-64 md:flex-col md:border-r md:border-b-0">
        <div className="sidebar-row flex items-center justify-between px-5 py-5 md:px-6">
          <Link href="/admin" className="flex items-center gap-3" title="Creator Tool">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary/20 text-primary">
              <Sparkles className="size-4" />
            </span>
            <span className="sidebar-label">
              <span className="block text-sm font-semibold tracking-tight">Creator Tool</span>
              <span className="text-muted-foreground block text-[10px] tracking-[0.16em] uppercase">Content OS</span>
            </span>
          </Link>
        </div>
        <AdminNav />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="admin-topbar border-border sticky top-0 z-10 border-b px-4 py-3 backdrop-blur-xl md:px-8">
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <SidebarToggle />
            <div className="ml-auto flex items-center gap-2">
              <Link href="/admin/clients/new" className="hidden items-center gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition hover:bg-primary/85 sm:flex">
                <Plus className="size-4" /> New client
              </Link>
              <ThemeToggle />
              <SignOutButton />
            </div>
          </div>
        </header>
        {mocksOnInProduction().length > 0 ? (
          <div role="alert" className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-center text-xs text-red-700">
            Live site in sample (mock) mode: {mocksOnInProduction().join(", ")}.{" "}
            {isMockAllowedInProduction()
              ? "ALLOW_MOCK_IN_PRODUCTION=true, so testing works, but nothing real is made or sent. Do not use with real clients."
              : "These steps are refused until you set them to false in the hosting settings."}
          </div>
        ) : null}
        {emailTestInbox() ? (
          <div className="notice border-x-0 border-t-0 px-4 py-2 text-center text-xs">
            Test email mode · every email (clients, admins, invites, login links) goes to {emailTestInbox()} · remove EMAIL_TEST_TO before real clients
          </div>
        ) : null}
        {isLocalAuthBypassEnabled() ? (
          <div className="notice border-x-0 border-t-0 px-4 py-2 text-center text-xs">
            Temporary admin bypass active · authentication is disabled until this switch is turned off
          </div>
        ) : null}
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
