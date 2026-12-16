import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AUTOPILOT_LEVELS,
  COUNTRIES,
  LANGUAGES,
  NICHE_PRESETS,
  soundAnswerList,
  splitSamples,
  WEEKDAYS,
} from "@/lib/brand-input";
import { getBrand, type BrandRow } from "@/lib/brands";
import { timezoneFor } from "@/lib/posting-times";
import { listPosts } from "@/lib/posts";
import { inviteClientAction } from "./invite-actions";
import { ClientInviteForm } from "@/components/admin/client-invite-form";
import { StyleKitForm } from "@/components/admin/style-kit-form";
import { isStyleKitName, kitForBrand, kitNameForBrand, VIDEO_LAYOUTS } from "@/lib/style-kits";
import { backgroundPhotoLinkAction, saveStyleKitAction, saveVideoTemplateAction } from "./style-actions";
import { backgroundPhotoPreview } from "@/lib/background-photo";
import { parseBackground } from "@/lib/studio-background";
import { TemplatePicker } from "@/components/template-picker";
import { isHexColour, isTemplateId } from "@/lib/templates";
import { ClientStepsButtons } from "@/components/admin/client-steps";
import { brandStep } from "@/lib/customer-onboarding";
import { emailClientReadyAction, sendProfileToClientAction } from "./client-steps-actions";
import { deleteClientAction } from "./delete-actions";
import { DeleteClient } from "@/components/admin/delete-client";

export default function BrandPage({ params }: PageProps<"/admin/clients/[id]">) {
  return (
    <AdminPage title="Overview" description="Where the client is, their style and production shortcuts.">
      <BrandDetail params={params} />
    </AdminPage>
  );
}

async function BrandDetail({ params }: Pick<PageProps<"/admin/clients/[id]">, "params">) {
  const { id } = await params;
  const brand = await getBrand(id);
  if (!brand) notFound();

  const label = <T extends { value: string | number; label: string }>(list: readonly T[], value: unknown) =>
    list.find((item) => item.value === value)?.label ?? String(value ?? "—");

  const savedBackground = parseBackground(brand.video_background);
  const photoPreview = await backgroundPhotoPreview(savedBackground?.photo);
  const hasProfile = brand.current_version > 0 && Boolean(brand.profile_md);
  const samples = splitSamples(brand.samples);
  const timezone = timezoneFor(brand.audience_countries);
  const posts = await listPosts(brand.id);
  const scriptCount = posts.reduce((count, post) => count + post.scripts.length, 0);
  const inProduction = posts.filter((post) => post.videos?.some((video) => ["queued", "rendering", "editing", "rendered", "audio_qa", "final_qa"].includes(video.status))).length;
  const approved = posts.filter((post) => ["approved", "delivered"].includes(post.status)).length;
  const needsReview = posts.filter((post) => post.status === "team_review").length;

  return (
    <div className="space-y-4">
      <p className="text-sm">
        <Link href={`/admin/clients/${brand.id}/names`} className="underline">
          How to say names →
        </Link>
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Client access</CardTitle>
          <p className="text-muted-foreground text-sm">Invite this client to sign in and view only their own calendar, scripts and videos.</p>
        </CardHeader>
        <CardContent>
          <ClientInviteForm action={inviteClientAction.bind(null, brand.id)} defaultEmail={brand.contact_email} />
        </CardContent>
      </Card>

      <ClientSteps brand={brand} hasProfile={hasProfile} />

      <Card>
        <CardHeader>
          <CardTitle>Video style</CardTitle>
          {isTemplateId(brand.video_template) ? (
            <p className="notice rounded-xl px-3 py-2 text-sm">
              Not used now: this client has a video template (below). The style here is used only if the template is set back to None.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm">
            Every video of this client uses this style: {kitForBrand(brand).label} ({kitForBrand(brand).suits}). {VIDEO_LAYOUTS.talking.label} posts:{" "}
            {VIDEO_LAYOUTS.talking.mix}. {VIDEO_LAYOUTS.story.label} posts: {VIDEO_LAYOUTS.story.mix}. A change applies to new videos only.
          </p>
        </CardHeader>
        <CardContent>
          <StyleKitForm
            action={saveStyleKitAction.bind(null, brand.id)}
            saved={isStyleKitName(brand.style_kit) ? brand.style_kit : null}
            nicheKit={kitNameForBrand({ niche: brand.niche })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Video template</CardTitle>
          <p className="text-muted-foreground text-sm">
            The look and colour new videos are made in. With a template, the AI picks the stock clips for each video, then the edit runs. The
            client can also choose (and change) this on their Your brand page; the next video always uses what is saved then.
          </p>
        </CardHeader>
        <CardContent>
          <TemplatePicker
            action={saveVideoTemplateAction.bind(null, brand.id)}
            saved={isTemplateId(brand.video_template) ? brand.video_template : null}
            allowNone
            buttonLabel="Save template"
            savedColour={isHexColour(brand.video_colour) ? brand.video_colour : null}
            colourAvailable={"video_colour" in brand}
            savedBackground={savedBackground}
            {...("video_background" in brand ? { photoLink: backgroundPhotoLinkAction.bind(null, brand.id), photoPreview } : {})}
          />
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/clients/${brand.id}/preview`} className="rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/85">
          Preview client dashboard →
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Production snapshot</CardTitle>
          <p className="text-muted-foreground text-sm">
            Times are local to {label(COUNTRIES, brand.audience_countries[0] ?? "PK")} ({timezone}).
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Scripts" value={scriptCount} />
            <Stat label="Videos in production" value={inProduction} />
            <Stat label="Videos approved" value={approved} />
            <Stat label="Needs review" value={needsReview} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Onboarding answers</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            <Row term="Niche">{label(NICHE_PRESETS, brand.niche)}</Row>
            <Row term="Audience">{brand.audience}</Row>
            <Row term="Offers">{brand.offers}</Row>
            <Row term="Tone">{brand.tone}</Row>
            <Row term="Language">{label(LANGUAGES, brand.language)}</Row>
            <Row term="Posting">
              {brand.posts_per_week} {brand.posts_per_week === 1 ? "video" : "videos"} a week · posting days to choose from:{" "}
              {brand.posting_days.map((d) => label(WEEKDAYS, d)).join(", ")}
            </Row>
            <Row term="Countries">{brand.audience_countries.map((c) => label(COUNTRIES, c)).join(", ")}</Row>
            <Row term="Autopilot">{label(AUTOPILOT_LEVELS, brand.autopilot_level)}</Row>
            <Row term="Banned words">{brand.banned_words.join(", ") || "None"}</Row>
          </dl>
          <h3 className="mt-4 text-sm font-medium">How they sound</h3>
          <dl className="mt-1 space-y-2 text-sm">
            {soundAnswerList(brand.sound_answers).map((item) => (
              <div key={item.question}>
                <dt className="text-muted-foreground">{item.question}</dt>
                <dd className="break-words whitespace-pre-wrap">{item.answer}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-4 text-sm font-medium">Writing samples ({samples.length})</h3>
          {samples.length > 0 ? (
            <ol className="mt-1 list-decimal space-y-2 pl-5 text-sm">
              {samples.map((sample, i) => (
                <li key={i} className="break-words whitespace-pre-wrap">
                  {sample}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">None saved.</p>
          )}
        </CardContent>
      </Card>

      <DeleteClient clientName={brand.name} action={deleteClientAction.bind(null, brand.id)} />
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="break-words whitespace-pre-wrap">{children}</dd>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

const STEP_TEXT: Record<ReturnType<typeof brandStep>, string> = {
  form: "Waiting for the client to fill in the brand form.",
  waiting_profile: "The client sent the brand form. Check the profile draft, then send it.",
  review_profile: "Profile sent. Waiting for the client to approve it.",
  approved: "The client approved the profile.",
  none: "The team filled in the brand. Send the profile when it is ready.",
};

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

/** Where the client is, and the emails the team sends them (profile, plan, scripts). */
function ClientSteps({ brand, hasProfile }: { brand: BrandRow; hasProfile: boolean }) {
  const step = brandStep({
    client_form_requested_at: brand.client_form_requested_at ?? null,
    client_form_submitted_at: brand.client_form_submitted_at ?? null,
    profile_sent_at: brand.profile_sent_at ?? null,
    profile_approved_at: brand.profile_approved_at ?? null,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Client steps</CardTitle>
        <p className="text-muted-foreground text-sm">{STEP_TEXT[step]}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-4">
          <div><dt className="text-muted-foreground text-xs">Form asked</dt><dd>{when(brand.client_form_requested_at)}</dd></div>
          <div><dt className="text-muted-foreground text-xs">Form sent</dt><dd>{when(brand.client_form_submitted_at)}</dd></div>
          <div><dt className="text-muted-foreground text-xs">Profile sent</dt><dd>{when(brand.profile_sent_at)}</dd></div>
          <div><dt className="text-muted-foreground text-xs">Profile approved</dt><dd>{when(brand.profile_approved_at)}</dd></div>
        </dl>
        {hasProfile ? null : <p className="text-muted-foreground text-sm">Write the profile first (Profile tab), then send it to the client.</p>}
        <ClientStepsButtons
          items={[
            ...(hasProfile
              ? [
                  {
                    key: "profile",
                    label: brand.profile_sent_at ? "Send profile again" : "Send profile to client",
                    action: sendProfileToClientAction.bind(null, brand.id),
                    primary: step === "waiting_profile" || step === "none",
                  },
                ]
              : []),
            { key: "plan", label: "Email client: plan ready", action: emailClientReadyAction.bind(null, brand.id, "plan"), primary: step === "approved" },
            { key: "scripts", label: "Email client: scripts ready", action: emailClientReadyAction.bind(null, brand.id, "scripts") },
          ]}
        />
      </CardContent>
    </Card>
  );
}
