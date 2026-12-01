import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, Clock3, FileText, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientFeedbackForm } from "@/components/customer/client-feedback-form";
import { BrandForm } from "@/components/onboarding/brand-form";
import { brandStep, getClientBrand, type ClientBrand } from "@/lib/customer-onboarding";
import { submitClientBrandAction } from "./actions";

export const metadata: Metadata = { title: "Your brand · Creator Tool" };

// Client → Your brand: step 1 the brand form (when the team asked for it), step 2 the brand
// profile the team sent (Approve, or Ask for a change with a note).
export default function BrandPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground text-sm">Loading your brand…</p>}>
      <BrandContent />
    </Suspense>
  );
}

const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

async function BrandContent() {
  const { brand, preview } = await getClientBrand();
  if (!brand) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardContent className="px-6 py-16 text-center">
          <h1 className="text-2xl font-semibold">Your workspace is being set up</h1>
          <p className="text-muted-foreground mt-2 text-sm">Your team will connect your brand here soon.</p>
        </CardContent>
      </Card>
    );
  }
  const step = brandStep(brand);
  return (
    <div className="space-y-6">
      {preview ? <div className="notice rounded-xl px-4 py-3 text-sm"><strong>Preview mode:</strong> read-only.</div> : null}
      <div>
        <p className="text-primary text-xs font-semibold tracking-[0.18em] uppercase">Your brand</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{brand.name}</h1>
        <p className="text-muted-foreground mt-2 max-w-xl text-sm">{intro(step)}</p>
      </div>
      <Steps step={step} />
      {step === "form" || step === "waiting_profile" ? (
        <Card>
          <CardHeader>
            <CardTitle>{step === "form" ? "Tell us about your brand" : "Your answers"}</CardTitle>
            <p className="text-muted-foreground mt-1 text-sm">
              {step === "form"
                ? "About 10 minutes. Your answers teach the AI how you talk, so every script sounds like you."
                : `Sent ${brand.client_form_submitted_at ? dateText(brand.client_form_submitted_at) : ""}. You can still change and resend them until your profile is ready.`}
            </p>
          </CardHeader>
          <CardContent>
            <BrandForm action={submitClientBrandAction} submitLabel={step === "form" ? "Send to the team" : "Update my answers"} defaults={brand.defaults} forClient />
          </CardContent>
        </Card>
      ) : null}
      {step === "review_profile" || step === "approved" ? <ProfileCard brand={brand} approved={step === "approved"} preview={preview} /> : null}
      {step === "none" ? (
        <Card>
          <CardContent className="text-muted-foreground px-6 py-10 text-center text-sm">Your team is preparing your brand profile. You will get an email when it is ready to review.</CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function intro(step: ReturnType<typeof brandStep>): string {
  switch (step) {
    case "form":
      return "Step 1: answer a few questions about your brand.";
    case "waiting_profile":
      return "Thanks! Your team is turning your answers into a brand profile. You will get an email when it is ready.";
    case "review_profile":
      return "Your brand profile is ready. Read it, then approve it or tell us what to change.";
    case "approved":
      return "You approved your brand profile. Your team uses it for every plan and script.";
    default:
      return "Your brand profile guides every plan and script your team writes.";
  }
}

function Steps({ step }: { step: ReturnType<typeof brandStep> }) {
  const order = ["form", "waiting_profile", "review_profile", "approved"] as const;
  const at = step === "none" ? 1 : order.indexOf(step);
  const items = [
    { label: "Your answers", icon: FileText },
    { label: "Team writes your profile", icon: Sparkles },
    { label: "You review it", icon: Clock3 },
    { label: "Approved", icon: CheckCircle2 },
  ];
  return (
    <ol className="grid gap-2 sm:grid-cols-4">
      {items.map(({ label, icon: Icon }, i) => (
        <li
          key={label}
          className={
            i < at || step === "approved"
              ? "flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs"
              : i === at
                ? "border-primary/40 bg-primary/10 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
                : "text-muted-foreground flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs"
          }
        >
          <Icon className="size-4 shrink-0" /> {label}
        </li>
      ))}
    </ol>
  );
}

function ProfileCard({ brand, approved, preview }: { brand: ClientBrand; approved: boolean; preview: boolean }) {
  return (
    <Card>
      <CardHeader className="border-b border-white/10">
        <CardTitle>Your brand profile</CardTitle>
        <p className="text-muted-foreground mt-1 text-sm">
          {approved && brand.profile_approved_at ? `Approved ${dateText(brand.profile_approved_at)}.` : brand.profile_sent_at ? `Sent to you ${dateText(brand.profile_sent_at)}.` : ""}
        </p>
      </CardHeader>
      <CardContent className="space-y-5 pt-5">
        <div className="rounded-xl border border-white/10 bg-black/10 p-4 text-sm leading-7 whitespace-pre-wrap">{brand.profile_md ?? "Your profile text is being prepared."}</div>
        {brand.pillars.length > 0 ? (
          <div>
            <p className="text-sm font-medium">Your content pillars</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {brand.pillars.map((pillar) => (
                <li key={pillar.name} className="rounded-xl border border-white/10 px-3 py-2 text-sm">
                  <span className="font-medium">{pillar.name}</span>
                  <span className="text-muted-foreground block text-xs">{pillar.description}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="grid gap-4 rounded-xl border border-primary/20 bg-primary/[0.06] p-4 sm:grid-cols-2">
          {approved ? null : (
            <div>
              <p className="text-sm font-medium">Looks right?</p>
              <p className="text-muted-foreground mt-1 mb-3 text-xs">Approve it and your team will plan your content.</p>
              <ClientFeedbackForm brandId={brand.id} kind="profile_approved" label="Approve profile" pendingLabel="Approving…" variant="default" disabled={preview} />
            </div>
          )}
          <div>
            <p className="text-sm font-medium">Ask for a change</p>
            <p className="text-muted-foreground mt-1 mb-3 text-xs">Tell the team what to add, remove or say differently.</p>
            <ClientFeedbackForm brandId={brand.id} kind="profile_change" label="Send to the team" placeholder="For example: I never use slang; my main offer is the free first call." disabled={preview} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
