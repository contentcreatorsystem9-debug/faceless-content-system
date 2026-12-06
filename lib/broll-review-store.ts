import "server-only";
import { z } from "zod";
import type { BrollReviewRow, BrollReviewStore, ReviewScene } from "@/lib/broll-review";
import type { StockCard } from "@/lib/broll";
import { createAdminClient } from "@/lib/supabase/admin";
import { stockCardSchema, templatePartSchema } from "@/lib/template-edit";
import { TEMPLATE_IDS } from "@/lib/templates";

// broll_reviews reads and writes (server only, with the secret key): the background job
// (trigger/broll-search.ts) and admin code after requireAdmin().

const rowSchema = z.object({
  video_id: z.string(),
  brand_id: z.string(),
  template: z.enum(TEMPLATE_IDS),
  status: z.enum(["waiting", "chosen"]),
  scenes: z.array(templatePartSchema.extend({ candidates: z.array(stockCardSchema) })),
  choices: z.record(z.string(), stockCardSchema.nullable()),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  created_at: z.string(),
});

const COLUMNS = "video_id, brand_id, template, status, scenes, choices, decided_by, decided_at, created_at";

const fail = (what: string, error: { message: string }): never => {
  throw new Error(`Could not ${what}: ${error.message}`);
};

export function createBrollReviewStore(): BrollReviewStore {
  const db = createAdminClient();
  const now = () => new Date().toISOString();
  return {
    async get(videoId) {
      const { data, error } = await db.from("broll_reviews").select(COLUMNS).eq("video_id", videoId).maybeSingle();
      if (error) fail("read the B-roll list", error);
      if (!data) return null;
      return rowSchema.parse(data) as BrollReviewRow;
    },
    async save(row) {
      const { error } = await db.from("broll_reviews").upsert(
        { ...row, status: "waiting", choices: {}, decided_by: null, decided_at: null, updated_at: now() },
        { onConflict: "video_id" },
      );
      if (error) fail("save the B-roll list", error);
    },
    async setScenes(videoId, scenes: ReviewScene[]) {
      const { error } = await db.from("broll_reviews").update({ scenes, updated_at: now() }).eq("video_id", videoId).eq("status", "waiting");
      if (error) fail("save the new search", error);
    },
    async claim(videoId, choices: Record<string, StockCard | null>, by) {
      const { data, error } = await db
        .from("broll_reviews")
        .update({ status: "chosen", choices, decided_by: by, decided_at: now(), updated_at: now() })
        .eq("video_id", videoId)
        .eq("status", "waiting")
        .select("video_id");
      if (error) fail("save the B-roll choice", error);
      return (data ?? []).length === 1;
    },
    async reopen(videoId) {
      const { data, error } = await db
        .from("broll_reviews")
        .update({ status: "waiting", updated_at: now() })
        .eq("video_id", videoId)
        .eq("status", "chosen")
        .select("video_id");
      if (error) fail("reopen the B-roll list", error);
      return (data ?? []).length === 1;
    },
  };
}

export type WaitingReview = {
  videoId: string;
  brandId: string;
  client: string;
  post: string;
  template: string;
  parts: number;
  since: string;
};

/** Admin → Choose B-roll: every video waiting for a choice, oldest first, with its client and post. */
export async function listWaitingReviews(): Promise<WaitingReview[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("broll_reviews")
    .select("video_id, brand_id, template, scenes, updated_at, brands(name), videos(posts(title))")
    .eq("status", "waiting")
    .order("updated_at", { ascending: true })
    .limit(100);
  if (error) fail("list the videos waiting for B-roll", error);
  type Row = {
    video_id: string;
    brand_id: string;
    template: string;
    scenes: unknown[];
    updated_at: string;
    brands: { name: string | null } | null;
    videos: { posts: { title: string | null } | null } | null;
  };
  return ((data ?? []) as unknown as Row[]).map((row) => ({
    videoId: row.video_id,
    brandId: row.brand_id,
    client: row.brands?.name ?? "Client",
    post: row.videos?.posts?.title ?? "Video",
    template: row.template,
    parts: Array.isArray(row.scenes) ? row.scenes.length : 0,
    since: row.updated_at,
  }));
}
