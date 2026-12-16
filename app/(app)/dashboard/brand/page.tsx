import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, Clock3, FileText, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientFeedbackForm } from "@/components/customer/client-feedback-form";
import { BrandForm } from "@/components/onboarding/brand-form";
import { BrandSentToast } from "@/components/customer/brand-sent-toast";
import { ProfileText } from "@/components/profile-text";
import { TemplatePicker } from "@/components/template-picker";
import { brandStep, getClientBrand, getClientVideoTemplate, type ClientBrand } from "@/lib/customer-onboarding";
import { submitClientBrandAction } from "./actions";
import { clientBackgroundPhotoLinkAction, saveClientTemplateAction } from "./template-actions";
import { backgroundPhotoPreview } from "@/lib/background-photo";

export const metadata: Metadata = { title: "Your brand · Creator Tool" };

// Client → Your brand: step 1 the brand form (when the team asked for it), step 2 the brand
// profile the team sent (Approve, or Ask for a change with a note).
export default function BrandPage() {
  return (
    <>
      <Suspense fallback={<p className="text-muted-foreground text-sm">Loading your brand…</p>}>
        <BrandContent />
      </Suspense>
      {/* After "Send to the team": a pop-up the client sees wherever the page is scrolled. */}
      <Suspense fallback={null}>
        <BrandSentToast />
      </Suspense>
    </>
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
        <StatusBanner step={step} />
      </div>
      <Steps step={step} />
      {/* After approval the look sits near the top (the long profile comes after it). */}
      {step === "approved" ? <VideoLook brandId={brand.id} preview={preview} /> : null}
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
      {step === "approved" ? null : <VideoLook brandId={brand.id} preview={preview} />}
    </div>
  );
}

/** "Your video look": the 9 templates; the saved one is ticked. Hidden until the database has the column. */
async function VideoLook({ brandId, preview }: { brandId: string; preview: boolean }) {
  const { available, template, colourAvailable, colour, backgroundAvailable, background } = await getClientVideoTemplate(brandId);
  if (!available) return null;
  const photoPreview = await backgroundPhotoPreview(background?.photo);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your video look</CardTitle>
        <p className="text-muted-foreground mt-1 text-sm">
          {template ? "This is the look and colour of your videos. You can change them any time; your next videos use what you save." : "Pick how your videos look and their colour. You can change it any time."}
        </p>
      </CardHeader>
      <CardContent>
        <TemplatePicker
          action={saveClientTemplateAction}
          saved={template}
          disabled={preview}
          savedColour={colour}
          colourAvailable={colourAvailable}
          savedBackground={background}
          {...(backgroundAvailable ? { photoLink: clientBackgroundPhotoLinkAction, photoPreview } : {})}
        />
      </CardContent>
    </Card>
  );
}

/** Where the client is, as a coloured banner: green when approved, blue while waiting, accent when it is their turn. */
function StatusBanner({ step }: { step: ReturnType<typeof brandStep> }) {
  const tone =
    step === "approved"
      ? { box: "border-emerald-500/40 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-50", icon: CheckCircle2, iconClass: "text-emerald-600 dark:text-emerald-400" }
      : step === "waiting_profile" || step === "none"
        ? { box: "border-sky-500/30 bg-sky-50 text-sky-950 dark:bg-sky-950/50 dark:text-sky-50", icon: Clock3, iconClass: "text-sky-600 dark:text-sky-400" }
        : { box: "border-primary/40 bg-primary/10 text-foreground", icon: Sparkles, iconClass: "text-primary" };
  const Icon = tone.icon;
  return (
    <div role="status" className={`mt-3 flex max-w-2xl items-start gap-3 rounded-xl border px-4 py-3 text-sm ${tone.box}`}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${tone.iconClass}`} />
      <p className="font-medium">{intro(step)}</p>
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
        <div className="space-y-3 rounded-xl border border-white/10 bg-black/[0.03] p-5 text-sm leading-7 dark:bg-white/[0.03]">
          {brand.profile_md ? <ProfileText markdown={brand.profile_md} /> : <p>Your profile text is being prepared.</p>}
        </div>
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
