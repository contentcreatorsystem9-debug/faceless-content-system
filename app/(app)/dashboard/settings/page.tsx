import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCustomerWorkspace } from "@/lib/customer-dashboard";
import { customerConsentStatus } from "@/lib/customer-labels";

export const metadata: Metadata = { title: "Settings · Creator Tool" };

// Audit fix 36: plain words for plan, brand, review level and consent; where to ask for changes.
const PLAN_LABELS: Record<string, string> = { creator: "Creator", pro: "Pro", agency: "Agency" };
const REVIEW_LABELS: Record<string, string> = {
  review_everything: "You approve each script and each finished video.",
  review_videos: "Scripts go straight to video; you approve each finished video.",
  full_autopilot: "Finished videos are approved for you after 24 hours if you don't review them.",
};

export default function SettingsPage() {
  return <Suspense fallback={<p className="text-muted-foreground text-sm">Loading settings…</p>}><SettingsContent /></Suspense>;
}

async function SettingsContent() {
  const { user, profile, brand, consent } = await getCustomerWorkspace();
  const twin = customerConsentStatus(consent?.admin_status);
  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground text-sm">Your workspace preferences</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Settings</h1>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Account</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Email" value={user.email} />
            <Row label="Plan" value={profile?.plan ? PLAN_LABELS[profile.plan] ?? profile.plan : "Set up by your team"} />
            <p className="text-muted-foreground pt-2 text-xs">To change your plan or billing, message your team.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Brand</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Name" value={brand?.name ?? "Being set up"} />
            <Row label="Niche" value={brand?.niche ?? "—"} />
            <Row label="Posts" value={brand ? `${brand.posts_per_week} per week` : "—"} />
            <Row label="Reviews" value={brand ? REVIEW_LABELS[brand.autopilot_level] ?? "Set by your team" : "—"} />
            <p className="text-muted-foreground pt-2 text-xs">
              Want something changed? Send a request from <Link href="/dashboard/consent" className="text-primary underline underline-offset-4">Brand &amp; Consent</Link>.
            </p>
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader><CardTitle>Digital twin consent</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label="Status" value={consent ? twin.title : "Not started"} />
            <p className="text-muted-foreground">{consent ? twin.detail : "Start your consent recording from Brand & Consent."}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
      <span className="text-muted-foreground sm:w-20 sm:shrink-0">{label}:</span>
      <span>{value}</span>
    </p>
  );
}
