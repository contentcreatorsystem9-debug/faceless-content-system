import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { demoBrand, demoBrandListItem, DEMO_BRAND_ID } from "@/lib/demo-data";
import { isLocalDemoMode } from "@/lib/config";

// Reads brands for the admin area. Uses the secret key, so call these only
// after requireAdmin() (admin pages load data inside <AdminPage>).

export type BrandRow = {
  id: string;
  owner_id: string;
  contact_email?: string | null;
  name: string;
  niche: string | null;
  audience: string | null;
  offers: string | null;
  tone: string | null;
  sound_answers: Record<string, string>;
  samples: string | null;
  banned_words: string[];
  language: "en" | "roman_urdu" | "hinglish";
  pillars: unknown;
  posting_days: number[];
  posts_per_week: number;
  audience_countries: string[];
  posting_times_override: unknown;
  autopilot_level: string;
  words_per_second: number;
  is_managed: boolean;
  paused: boolean;
  /** lib/style-kits.ts; null = the niche's kit. Older rows/demo may not have it. */
  style_kit?: string | null;
  /** lib/templates.ts id, null = old style (migration 20261207010000; older rows may not have it). */
  video_template?: string | null;
  /** #RRGGBB in place of the template's accent (migration 20261211010000; absent before it). */
  video_colour?: string | null;
  /** Studio Pop background (lib/studio-background.ts; migration 20261216020000; absent before it). */
  video_background?: unknown;
  /** Client onboarding (migration 20261201020000; older rows/demo may not have them). */
  client_form_requested_at?: string | null;
  client_form_submitted_at?: string | null;
  profile_sent_at?: string | null;
  profile_approved_at?: string | null;
  profile_md: string | null;
  current_version: number;
  created_at: string;
};

export type BrandVersionRow = {
  id: string;
  version: number;
  source: "generated" | "edited";
  created_at: string;
};

export async function listBrandVersions(brandId: string): Promise<BrandVersionRow[]> {
  if (isLocalDemoMode() && brandId === DEMO_BRAND_ID) return [];
  const { data, error } = await createAdminClient()
    .from("brand_versions")
    .select("id, version, source, created_at")
    .eq("brand_id", brandId)
    .order("version", { ascending: false })
    .limit(20);
  if (error) throw new Error(`Could not load profile history: ${error.message}`);
  return (data ?? []) as BrandVersionRow[];
}

export type BrandListItem = Pick<BrandRow, "id" | "name" | "niche" | "is_managed" | "current_version" | "created_at">;

export async function listBrands(): Promise<BrandListItem[]> {
  if (isLocalDemoMode()) return [demoBrandListItem()];
  const { data, error } = await createAdminClient()
    .from("brands")
    .select("id, name, niche, is_managed, current_version, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load clients: ${error.message}`);
  return (data ?? []) as BrandListItem[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isBrandId(id: string): boolean {
  return UUID.test(id);
}

export async function getBrand(id: string): Promise<BrandRow | null> {
  if (!isBrandId(id)) return null;
  if (isLocalDemoMode() && id === DEMO_BRAND_ID) return demoBrand();
  const { data, error } = await createAdminClient().from("brands").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load client: ${error.message}`);
  return (data as BrandRow | null) ?? null;
}
