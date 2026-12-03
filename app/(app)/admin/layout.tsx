import Link from "next/link";
import type { Metadata } from "next";
import { Bell, Command, Plus, Sparkles } from "lucide-react";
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
          <span className="sidebar-extra text-muted-foreground hidden text-xs md:block">⌘K</span>
        </div>
        <AdminNav />
        <div className="sidebar-extra mt-auto hidden border-t border-white/10 p-4 md:block">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">AD</span>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium">Admin workspace</p>
                <p className="text-muted-foreground truncate text-[11px]">Operations team</p>
              </div>
              <span className="ml-auto size-2 rounded-full bg-emerald-400" />
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="admin-topbar border-border sticky top-0 z-10 border-b px-4 py-3 backdrop-blur-xl md:px-8">
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <SidebarToggle />
            <div className="relative hidden max-w-md flex-1 md:block">
              <Command className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2" />
              <input readOnly placeholder="Search clients, scripts, videos..." className="admin-search h-10 w-full rounded-xl border bg-white/[0.04] pl-10 pr-4 text-sm outline-none placeholder:text-muted-foreground/70" />
            </div>
            <div className="flex items-center gap-2 md:ml-auto">
              <Link href="/admin/clients/new" className="hidden items-center gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition hover:bg-primary/85 sm:flex">
                <Plus className="size-4" /> New client
              </Link>
              <button type="button" aria-label="Notifications" className="text-muted-foreground hover:bg-muted relative rounded-xl border border-white/10 p-2.5 transition">
                <Bell className="size-4" />
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[var(--brand-pink)]" />
              </button>
              <ThemeToggle />
              <Link href="/admin" className="text-muted-foreground hover:text-foreground rounded-xl border border-white/10 px-3 py-2 text-xs transition">Admin home</Link>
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
