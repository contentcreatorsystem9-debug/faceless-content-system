import { logger, schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { notifyAdmins } from "../lib/admin-notify";
import { prepareBrollReview } from "../lib/broll-review";
import { createBrollReviewStore } from "../lib/broll-review-store";
import { runClaudeTask } from "../lib/claude";
import { gateCrashed } from "../lib/qa/pipeline";
import { createPipelineStore } from "../lib/qa/pipeline-store";
import { createDirector } from "../lib/scene-director";
import { getCardSearch } from "../lib/stock-cards";

// Choose B-roll, step 1 (lib/broll-review.ts): for a client with a template, after Gate 3 passed.
// The scene director splits the final script into parts, the free stock searches offer clips and
// photos for each middle part (nothing downloaded), and the list waits for an admin on
// Admin → Choose B-roll. The admins get one email. Started by audio-qa (key broll-search-<video>-1).

export const brollSearchPayload = z.object({ videoId: z.string().uuid() });

/** A crash after the last retry: the video (still in audio_qa) goes to the QA queue with a plain reason. */
export async function brollSearchFailed({ payload, error }: { payload: { videoId: string }; error: unknown }): Promise<void> {
  await gateCrashed("broll", payload.videoId, error, createPipelineStore());
}

export const brollSearchTask = schemaTask({
  id: "broll-search",
  schema: brollSearchPayload,
  // Light work: one AI call (the director) and a few stock searches.
  machine: "small-2x",
  maxDuration: 600,
  retry: { maxAttempts: 3, minTimeoutInMs: 30_000, maxTimeoutInMs: 300_000, factor: 2 },
  onFailure: brollSearchFailed,
  run: async ({ videoId }) => {
    const pipeline = createPipelineStore();
    const outcome = await prepareBrollReview(videoId, {
      pipeline,
      reviews: createBrollReviewStore(),
      search: getCardSearch(),
      director: createDirector(async () => {
        const gate = await pipeline.getGateContext(videoId);
        if (!gate) throw new Error("the video has no brand to direct for");
        return gate.brand;
      }, (task, context) => runClaudeTask(task, context)),
    });
    logger.log("B-roll offers ready", { videoId, ...outcome });
    if (outcome.status === "waiting") {
      const ctx = await pipeline.getGateContext(videoId);
      if (ctx) {
        await notifyAdmins({
          brandId: ctx.video.brand_id,
          kind: "admin_notice",
          subject: `Choose B-roll: ${ctx.brand.name || "a client"}`,
          lines: [
            `A video for ${ctx.brand.name || "a client"} is waiting for its B-roll: ${outcome.parts} parts, ${outcome.offered} clips and photos offered.`,
            "Open Admin → Choose B-roll, pick a clip for each part (or None), then press Make the edit.",
          ],
        });
      }
    }
    return outcome;
  },
});
