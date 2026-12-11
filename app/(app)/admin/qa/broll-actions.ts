"use server";

import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { reopenBrollReview } from "@/lib/broll-review";
import { createBrollReviewStore } from "@/lib/broll-review-store";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import type { brollSearchTask } from "@/trigger/broll-search";

// QA queue → "Pick new B-roll" for a video drawn on a template (lib/broll-review.ts): the video
// leaves the queue, the AI picks new clips (not the ones it used last time) and the edit runs again.
// Same HeyGen video: no HeyGen cost. Admin FIRST, then zod.

export async function pickNewBrollAction(id: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!z.string().uuid().safeParse(id).success) return { status: "error", message: "Video not found." };
  try {
    await reopenBrollReview(id, { pipeline: createPipelineStore(), reviews: createBrollReviewStore() });
    const idempotencyKey = await idempotencyKeys.create(`broll-search-${id}-again-${Date.now()}`, { scope: "global" });
    await tasks.trigger<typeof brollSearchTask>("broll-search", { videoId: id, again: true }, { idempotencyKey });
    revalidatePath("/admin/qa");
    return { status: "ok", message: "New B-roll is being picked. The new edit comes back to this queue." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] pick new B-roll failed", { videoId: id }, error);
    return { status: "error", message: plainAdminMessage(error, "Could not start it. Please try again.") };
  }
}
