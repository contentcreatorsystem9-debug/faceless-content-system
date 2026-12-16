import "server-only";
import { pillarSchema } from "@/lib/ai-schemas";
import { splitSamples, type BrandFormDefaults } from "@/lib/brand-input";
import { requireUser } from "@/lib/auth";
import { isReadOnlyPortal } from "@/lib/customer-access";
import { isPreviewBrandId, previewBrandId } from "@/lib/customer-preview";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { parseBackground, type StudioBackground } from "@/lib/studio-background";
import { isHexColour, isTemplateId, type TemplateId } from "@/lib/templates";

// The client's "Your brand" screen (/dashboard/brand): the brand form the client fills in
// (when the team asked for it), then the brand profile the team sent for approval.
// Reads customer-granted columns only (migrations 20261130010000, 20261201020000).

export type BrandStatusDates = {
  client_form_requested_at: string | null;
  client_form_submitted_at: string | null;
  profile_sent_at: string | null;
  profile_approved_at: string | null;
};

/**
 * Where the client is:
 * - form:            the team asked them to fill in the brand form, not sent yet;
 * - waiting_profile: form sent, the team is writing the profile;
 * - review_profile:  the team sent the profile, waiting for Approve or a change request;
 * - approved:        the client approved the profile;
 * - none:            the team filled everything in themselves and has not sent a profile.
 */
export type BrandStep = "form" | "waiting_profile" | "review_profile" | "approved" | "none";

export function brandStep(dates: BrandStatusDates): BrandStep {
  if (dates.profile_approved_at) return "approved";
  if (dates.profile_sent_at) return "review_profile";
  if (dates.client_form_requested_at && !dates.client_form_submitted_at) return "form";
  if (dates.client_form_submitted_at) return "waiting_profile";
  return "none";
}

export type ClientBrand = BrandStatusDates & {
  id: string;
  name: string;
  defaults: BrandFormDefaults;
  profile_md: string | null;
  pillars: { name: string; description: string }[];
};

const COLUMNS =
  "id, name, niche, audience, offers, tone, sound_answers, samples, banned_words, language, posting_days, posts_per_week, audience_countries, profile_md, pillars, client_form_requested_at, client_form_submitted_at, profile_sent_at, profile_approved_at";

export async function getClientBrand(): Promise<{ brand: ClientBrand | null; preview: boolean }> {
  const user = await requireUser("/dashboard/brand");
  const preview = isReadOnlyPortal(user);
  const requestedPreview = await previewBrandId();
  const db = preview ? createAdminClient() : await createClient();
  let query = db.from("brands").select(COLUMNS).order("created_at", { ascending: true }).limit(1);
  if (preview && isPreviewBrandId(requestedPreview)) query = query.eq("id", requestedPreview);
  if (!preview) query = query.eq("owner_id", user.id);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`Could not load your brand: ${error.message}`);
  if (!data) return { brand: null, preview };
  const row = data as Record<string, unknown>;
  const pillars = pillarSchema.array().safeParse(row.pillars);
  return {
    preview,
    brand: {
      id: row.id as string,
      name: row.name as string,
      profile_md: (row.profile_md as string | null) ?? null,
      pillars: pillars.success ? pillars.data : [],
      client_form_requested_at: (row.client_form_requested_at as string | null) ?? null,
      client_form_submitted_at: (row.client_form_submitted_at as string | null) ?? null,
      profile_sent_at: (row.profile_sent_at as string | null) ?? null,
      profile_approved_at: (row.profile_approved_at as string | null) ?? null,
      defaults: {
        name: row.name as string,
        niche: (row.niche as string | null) ?? undefined,
        audience: (row.audience as string | null) ?? undefined,
        offers: (row.offers as string | null) ?? undefined,
        tone: (row.tone as string | null) ?? undefined,
        sound_answers: (row.sound_answers as Record<string, string> | null) ?? undefined,
        samples: splitSamples(row.samples as string | null),
        banned_words: (row.banned_words as string[] | null) ?? undefined,
        language: (row.language as string | null) ?? undefined,
        posting_days: (row.posting_days as number[] | null) ?? undefined,
        posts_per_week: (row.posts_per_week as number | null) ?? undefined,
        audience_countries: (row.audience_countries as string[] | null) ?? undefined,
      },
    },
  };
}

/**
 * The client's saved video look. Call only with a brand id from getClientBrand (already the
 * client's own, or the admin preview). Before migration 20261207010000 the column is missing:
 * then "unavailable" and the page hides the picker instead of breaking.
 */
export async function getClientVideoTemplate(
  brandId: string,
): Promise<{
  available: boolean;
  template: TemplateId | null;
  colourAvailable: boolean;
  colour: string | null;
  backgroundAvailable: boolean;
  background: StudioBackground | null;
}> {
  // Newer columns may not exist yet (background 20261216020000, colour 20261211010000): then fewer.
  const db = createAdminClient();
  const withBackground = await db.from("brands").select("video_template, video_colour, video_background").eq("id", brandId).maybeSingle();
  const backgroundAvailable = !withBackground.error;
  const withColour = backgroundAvailable ? withBackground : await db.from("brands").select("video_template, video_colour").eq("id", brandId).maybeSingle();
  const colourAvailable = !withColour.error;
  const { data, error } = colourAvailable ? withColour : await db.from("brands").select("video_template").eq("id", brandId).maybeSingle();
  if (error) {
    console.error("[dashboard] video template not loaded:", error.message);
    return { available: false, template: null, colourAvailable: false, colour: null, backgroundAvailable: false, background: null };
  }
  const row = data as { video_template?: unknown; video_colour?: unknown; video_background?: unknown } | null;
  const value = row?.video_template;
  return {
    available: true,
    template: isTemplateId(value) ? value : null,
    colourAvailable,
    colour: isHexColour(row?.video_colour) ? row.video_colour : null,
    backgroundAvailable,
    background: parseBackground(row?.video_background),
  };
}
