import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { ProfileEditForm, WriteProfileButton } from "@/components/admin/brand-profile-forms";
import { ClientStepsButtons } from "@/components/admin/client-steps";
import { ProfileText } from "@/components/profile-text";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pillarSchema } from "@/lib/ai-schemas";
import { getBrand, listBrandVersions, type BrandRow } from "@/lib/brands";
import { listClientFeedback } from "@/lib/client-feedback-store";
import { ActionForm } from "@/components/admin/action-form";
import { generateBrandProfile, renameClientAction, saveProfileEdit } from "../actions";
import { sendProfileToClientAction } from "../client-steps-actions";

// Admin → client → Profile: the one brand profile both sides use. The team edits the text and
// the pillars (add or remove, 4 to 6) and saves a new version; the client reads that same version
// on Your brand (brands.profile_md + brands.pillars), shown here on the right as they see it.

export default function ClientProfilePage({ params }: PageProps<"/admin/clients/[id]/profile">) {
  return (
    <AdminPage title="Profile" description="Edit the brand profile and pillars. What you save here is what the client sees.">
      <ProfileWorkspace params={params} />
    </AdminPage>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

async function ProfileWorkspace({ params }: Pick<PageProps<"/admin/clients/[id]/profile">, "params">) {
  const { id } = await params;
  const brand = await getBrand(id);
  if (!brand) notFound();

  const parsed = pillarSchema.array().safeParse(brand.pillars);
  const pillars = parsed.success ? parsed.data : [];
  const hasProfile = brand.current_version > 0 && Boolean(brand.profile_md);
  const [versions, feedback] = await Promise.all([listBrandVersions(brand.id), listClientFeedback(brand.id)]);
  const openRequests = feedback.filter((item) => item.kind === "profile_change" && item.status === "open");

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Client name</CardTitle>
        </CardHeader>
        <CardContent className="max-w-sm">
          <ActionForm
            action={renameClientAction.bind(null, brand.id)}
            label="Save name"
            pendingLabel="Saving…"
            textField={{ name: "name", label: "Shown in scripts, on the name tag and on the end card of videos.", minLength: 1, maxLength: 80, defaultValue: brand.name }}
            variant="outline"
            size="sm"
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Brand profile {hasProfile ? `· version ${brand.current_version}` : ""}</CardTitle>
            <p className="text-muted-foreground mt-1 text-sm">How the client sounds, who they talk to, and their content pillars.</p>
          </div>
          <ClientState brand={brand} hasProfile={hasProfile} />
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <WriteProfileButton action={generateBrandProfile.bind(null, brand.id)} hasProfile={hasProfile} />
          {hasProfile ? (
            <div className="sm:min-w-80">
              <ClientStepsButtons
                items={[
                  {
                    key: "send",
                    label: brand.profile_sent_at ? "Send profile again" : "Send profile to client",
                    action: sendProfileToClientAction.bind(null, brand.id),
                  },
                ]}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {openRequests.length > 0 ? (
        <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
          <p className="font-medium">The client asked for a change</p>
          <ul className="mt-1 space-y-1">
            {openRequests.map((item) => (
              <li key={item.id}>
                “{item.message || "No note"}” <span className="opacity-70">· {day(item.created_at)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs opacity-80">Edit the profile below and save: the request is then marked done. Then press Send profile again.</p>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Edit</CardTitle>
            <p className="text-muted-foreground text-sm">Saving makes a new version. The old one stays in the history below.</p>
          </CardHeader>
          <CardContent>
            <ProfileEditForm key={brand.current_version} action={saveProfileEdit.bind(null, brand.id)} profileMd={brand.profile_md ?? ""} pillars={pillars} />
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>What the client sees</CardTitle>
            <p className="text-muted-foreground text-sm">Saved version, as it shows on the client’s Your brand page.</p>
          </CardHeader>
          <CardContent className="space-y-5">
            {hasProfile ? (
              <>
                <div className="space-y-3 rounded-xl border bg-black/[0.03] p-5 text-sm leading-7 dark:bg-white/[0.03]">
                  <ProfileText markdown={brand.profile_md ?? ""} />
                </div>
                {pillars.length > 0 ? (
                  <div>
                    <p className="text-sm font-medium">Content pillars</p>
                    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                      {pillars.map((pillar) => (
                        <li key={pillar.name} className="rounded-xl border px-3 py-2 text-sm">
                          <span className="font-medium">{pillar.name}</span>
                          <span className="text-muted-foreground block text-xs">{pillar.description}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="text-muted-foreground text-sm">No profile yet. Press Write profile (the AI drafts it from the onboarding answers), or write it on the left and save.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {versions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y text-sm">
              {versions.map((v) => (
                <li key={v.id} className="flex justify-between py-1.5">
                  <span>
                    Version {v.version} · {v.source === "generated" ? "written by AI" : "edited by the team"}
                    {v.version === brand.current_version ? <span className="text-primary ml-2 text-xs font-medium">current</span> : null}
                  </span>
                  <span className="text-muted-foreground">{day(v.created_at)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** Where the client is with this profile, as one coloured chip. */
function ClientState({ brand, hasProfile }: { brand: BrandRow; hasProfile: boolean }) {
  const chip = "inline-flex shrink-0 rounded-full border px-3 py-1 text-xs whitespace-nowrap";
  if (!hasProfile) return <span className={`${chip} text-muted-foreground`}>No profile yet</span>;
  if (brand.profile_approved_at)
    return <span className={`${chip} border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200`}>Approved by client · {day(brand.profile_approved_at)}</span>;
  if (brand.profile_sent_at)
    return <span className={`${chip} border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200`}>Sent · waiting for the client · {day(brand.profile_sent_at)}</span>;
  return <span className={`${chip} border-primary/40 bg-primary/10 text-primary`}>Not sent to the client yet</span>;
}
