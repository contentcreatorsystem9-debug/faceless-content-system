"use server";

import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { isMockHeygen, readEnv } from "@/lib/config";
import { heygen } from "@/lib/heygen";
import { createSpendStore } from "@/lib/heygen-spend-store";
import type { ActionState } from "@/lib/plain-error";
import { PlainError } from "@/lib/plain-error";
import { NEEDS_SPEND_CONFIRM, RENDER_UNKNOWN, createPostRender, pollRenderOnce, renderVideo } from "@/lib/render";
import { renderSpeech } from "@/lib/render-speech";
import { canRetryVideo } from "@/lib/qa/script-override";
import { createAdminClient } from "@/lib/supabase/admin";
import { createVideoFiles, createVideoStore } from "@/lib/video-store";
import type { renderVideoTask } from "@/trigger/render-video";

// Admin → client → plan → "Make video" on an approved post (Phase 3 item 7).
// Admin FIRST, then zod. Real renders (MOCK_HEYGEN=false) need the "I agree
// to spend" box and run only in the render-video task (key = our video id),
// never from a page. Mock mode without a Trigger key renders here for free.

const FAILED = "Something went wrong. Please try again in a minute.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const confirmSchema = z.object({ confirm_spend: z.literal("yes").optional() });

export async function makeVideoAction(postId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!UUID.test(postId)) return { status: "error", message: "Post not found." };
  const raw = formData.get("confirm_spend");
  const parsed = confirmSchema.safeParse({ confirm_spend: typeof raw === "string" ? raw : undefined });
  if (!parsed.success) return { status: "error", message: "Tick “I agree to spend” to confirm." };
  const confirmSpend = parsed.data.confirm_spend === "yes";
  try {
    const videos = createVideoStore();
    const client = heygen({ forPage: true });
    if (!client.mock && !confirmSpend) return { status: "error", message: NEEDS_SPEND_CONFIRM };
    if (!readEnv("TRIGGER_SECRET_KEY") && (!isMockHeygen() || !client.mock)) {
      return { status: "error", message: "Real renders run in the background: add TRIGGER_SECRET_KEY first. Nothing was sent to HeyGen." };
    }
    const video = await createPostRender(postId, { videos });
    const page = `/admin/clients/${video.brand_id}`;
    if (readEnv("TRIGGER_SECRET_KEY")) {
      // Audit 5 Dec 2026: a video already sent to HeyGen is never sent again from here.
      if (video.status !== "queued") {
        revalidatePath(page);
        return { status: "ok", message: "This video is already being made. This page updates by itself." };
      }
      // A queued video (new, or back in the queue after a pause, the daily cap or busy slots) is
      // started again. The key lasts 10 minutes, so a double click starts one task, and a press
      // later really tries again. A second paid render is impossible: the render claims the video
      // in the database first (claim_render_slot) and never POSTs a claimed video.
      const idempotencyKey = await idempotencyKeys.create(`render-${video.id}`, { scope: "global" });
      await tasks.trigger<typeof renderVideoTask>("render-video", { videoId: video.id, confirmSpend }, { idempotencyKey, idempotencyKeyTTL: "10m" });
      revalidatePath(page);
      return { status: "ok", message: "Video started. This page updates by itself." };
    }
    const started = await renderVideo(video.id, { videos, heygen: client, spend: createSpendStore(), confirmSpend, speech: renderSpeech() });
    if (started.status === "waiting") {
      return { status: "error", message: "All 10 render slots are busy. The video is queued: press again in a few minutes." };
    }
    if (started.status === "unknown") {
      revalidatePath(page);
      return { status: "error", message: RENDER_UNKNOWN };
    }
    await pollRenderOnce(video.id, { videos, heygen: client, files: createVideoFiles() });
    revalidatePath(page);
    return { status: "ok", message: "Mock video made (no HeyGen call, nothing spent). The raw file is saved." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] make video failed", { postId }, error);
    return { status: "error", message: plainAdminMessage(error, FAILED) };
  }
}
/** "Try video again": back to approved (canRetryVideo, re-checked here on fresh rows). Admin FIRST. */
export async function retryVideoAction(postId: string, _prev: ActionState): Promise<ActionState> {
  await requireAdmin();
  if (!UUID.test(postId)) return { status: "error", message: "Post not found." };
  try {
    const db = createAdminClient();
    const { data: post, error } = await db
      .from("posts")
      .select("id, brand_id, status, scripts(version, qa_status), videos(kind, status)")
      .eq("id", postId)
      .maybeSingle();
    if (error) throw error;
    if (!post) return { status: "error", message: "Post not found." };
    if (!canRetryVideo(post)) return { status: "error", message: "This post cannot be tried again right now. Reload the page." };
    // Only while still in team_review: a double click or a stale tab changes nothing.
    const { data: moved, error: moveError } = await db
      .from("posts")
      .update({ status: "approved", status_reason: null })
      .eq("id", postId)
      .eq("status", "team_review")
      .select("id");
    if (moveError) throw moveError;
    revalidatePath(`/admin/clients/${post.brand_id}`, "layout");
    if (!moved || moved.length === 0) return { status: "error", message: "This post changed in the meantime. Reload the page." };
    return { status: "ok", message: "Ready again. Press Create video when you want to make it (the spend box still asks)." };
  } catch (error) {
    logAdminError("[admin] try video again failed", { postId }, error);
    return { status: "error", message: plainAdminMessage(error, FAILED) };
  }
}
