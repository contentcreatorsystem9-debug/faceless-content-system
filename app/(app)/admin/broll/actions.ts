"use server";

import { tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { reopenBrollReview, searchAgain, startTemplateEdit } from "@/lib/broll-review";
import { createBrollReviewStore } from "@/lib/broll-review-store";
import { isTrackName } from "@/lib/music-store";
import { parsePercent } from "@/lib/music-levels";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import { getCardSearch } from "@/lib/stock-cards";
import type { editVideoTask } from "@/trigger/edit-video";

// Admin → Choose B-roll (lib/broll-review.ts). Admin FIRST in every action, then zod.
// Searching is free (stock search APIs only: no AI, no download, no HeyGen).

const videoId = z.string().uuid();

/** "Search again" for one part with the admin's own words. */
export async function searchAgainAction(id: string, part: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.object({ id: videoId, part: z.number().int().min(1).max(40), words: z.string().max(200) }).safeParse({ id, part, words: formData.get("words") ?? "" });
  if (!parsed.success) return { status: "error", message: "Write a few words to search for." };
  try {
    const found = await searchAgain({ videoId: parsed.data.id, part: parsed.data.part, words: parsed.data.words }, { reviews: createBrollReviewStore(), search: getCardSearch() });
    revalidatePath(`/admin/broll/${parsed.data.id}`);
    return { status: "ok", message: `${found} new clips and photos found.` };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] B-roll search again failed", { videoId: id }, error);
    return { status: "error", message: plainAdminMessage(error, "The search did not work. Try again in a minute.") };
  }
}

/** "Make the edit": every part's choice (an offer id, or "none"). */
export async function makeEditAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  if (!videoId.safeParse(id).success) return { status: "error", message: "Video not found." };
  const picks: Record<string, string | null> = {};
  const musicField = formData.get("music");
  const music = typeof musicField === "string" && isTrackName(musicField) ? musicField : undefined;
  const volumeField = formData.get("music_volume");
  const volume = typeof volumeField === "string" ? parsePercent(volumeField) : undefined;
  for (const [key, value] of formData.entries()) {
    const part = /^part-(\d{1,2})$/.exec(key)?.[1];
    if (!part || typeof value !== "string") continue;
    picks[part] = value === "none" || value === "" ? null : value.slice(0, 200);
  }
  try {
    await startTemplateEdit(
      { videoId: id, picks, admin: admin.email, ...(music ? { music } : {}), ...(volume ? { volume } : {}) },
      {
        pipeline: createPipelineStore(),
        reviews: createBrollReviewStore(),
        start: async (job, key) => {
          await tasks.trigger<typeof editVideoTask>("edit-video", job, { idempotencyKey: `${key}-${Date.now()}` });
        },
      },
    );
    revalidatePath("/admin/broll");
    return { status: "ok", message: "Edit started. The finished video comes to the QA queue." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] B-roll edit failed to start", { videoId: id }, error);
    return { status: "error", message: plainAdminMessage(error, "The edit could not be started. Please try again.") };
  }
}

/** QA queue → "Choose B-roll again". */
export async function chooseAgainAction(id: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!videoId.safeParse(id).success) return { status: "error", message: "Video not found." };
  try {
    await reopenBrollReview(id, { pipeline: createPipelineStore(), reviews: createBrollReviewStore() });
    revalidatePath("/admin/qa");
    revalidatePath("/admin/broll");
    return { status: "ok", message: "Sent back to Choose B-roll. Open it there, change the clips, then press Make the edit." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] choose B-roll again failed", { videoId: id }, error);
    return { status: "error", message: plainAdminMessage(error, "Could not send it back. Please try again.") };
  }
}
