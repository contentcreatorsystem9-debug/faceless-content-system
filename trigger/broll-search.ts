import { logger, schemaTask, tasks } from "@trigger.dev/sdk";
import { z } from "zod";
import { autoPicks, choicesFrom, planFromChoices, prepareBrollReview, startTemplateEdit } from "../lib/broll-review";
import { createBrollReviewStore } from "../lib/broll-review-store";
import { percentForGain } from "../lib/music-levels";
import { editManifestSchema } from "../lib/qa/edit-manifest";
import { runClaudeTask } from "../lib/claude";
import { gateCrashed } from "../lib/qa/pipeline";
import { createPipelineStore } from "../lib/qa/pipeline-store";
import { createDirector } from "../lib/scene-director";
import { getCardSearch, loadCardPreview } from "../lib/stock-cards";
import { directStudio, studioInputsOf } from "../lib/studio-director";
import { isStudioTemplate } from "../lib/templates";
import type { editVideoTask } from "./edit-video";

// Template B-roll (lib/broll-review.ts), for a client with a template, after Gate 3 passed:
// the scene director splits the final script into parts, the free stock searches offer clips and
// photos for each middle part, the AI looks at the preview pictures and picks one per part (or
// none: a design), and the edit starts. No person picks (owner, 11 Dec 2026). Started by audio-qa
// (key broll-search-<video>-1), or by the QA queue's "Pick new B-roll" (again = true: the clips of
// the last edit are not used again).

export const brollSearchPayload = z.object({ videoId: z.string().uuid(), again: z.boolean().optional() });

/** A crash after the last retry: the video (still in audio_qa) goes to the QA queue with a plain reason. */
export async function brollSearchFailed({ payload, error }: { payload: { videoId: string }; error: unknown }): Promise<void> {
  await gateCrashed("broll", payload.videoId, error, createPipelineStore());
}

export const brollSearchTask = schemaTask({
  id: "broll-search",
  schema: brollSearchPayload,
  // Light work: the director, a few stock searches and small picture checks.
  machine: "small-2x",
  maxDuration: 900,
  retry: { maxAttempts: 3, minTimeoutInMs: 30_000, maxTimeoutInMs: 300_000, factor: 2 },
  onFailure: brollSearchFailed,
  run: async ({ videoId, again }) => {
    const pipeline = createPipelineStore();
    const reviews = createBrollReviewStore();
    // Pick new B-roll: the clips the last edit used are not chosen again.
    const before = again ? await reviews.get(videoId) : null;
    const avoid = new Set(Object.values(before?.choices ?? {}).flatMap((card) => (card ? [card.id] : [])));
    // ...and the music of the last edit stays (a Storage track and its volume).
    const lastMusic = again ? editManifestSchema.safeParse((await pipeline.getGateContext(videoId))?.video.edit_manifest) : null;
    const music = lastMusic?.success && lastMusic.data.music?.bed_id.startsWith("storage:") ? lastMusic.data.music : null;

    const director = createDirector(async () => {
      const gate = await pipeline.getGateContext(videoId);
      if (!gate) throw new Error("the video has no brand to direct for");
      return gate.brand;
    }, (task, context) => runClaudeTask(task, context));

    const outcome = await prepareBrollReview(videoId, { pipeline, reviews, search: getCardSearch(), director });
    logger.log("B-roll offers ready", { videoId, ...outcome });
    if (outcome.status !== "waiting") return outcome;

    const review = await reviews.get(videoId);
    if (!review) throw new Error("the B-roll list was not saved");
    // Studio Pop also keeps the other pictures that fitted (reel cards, wall cards, a phone feed).
    const studio = isStudioTemplate(review.template);
    const extras: Record<string, string[]> = {};
    const picks = await autoPicks(review, { director, loadPreview: loadCardPreview }, avoid, studio ? extras : undefined);
    const chosen = Object.values(picks).filter(Boolean).length;
    logger.log("B-roll picked", { videoId, parts: Object.keys(picks).length, chosen });
    // ...and Claude chooses the block of each part (the rules check it; on any failure the rules choose).
    const direction = studio
      ? await directStudio({
          parts: studioInputsOf(planFromChoices(review, choicesFrom(review, picks), extras).parts),
          durationS: Math.max(...review.scenes.map((s) => s.end_s)),
          ...(director.studio ? { ask: director.studio } : {}),
        })
      : undefined;
    if (direction) logger.log("Studio blocks", { videoId, by: direction.by, blocks: direction.parts.map((p) => p.block).join(",") });

    await startTemplateEdit(
      {
        videoId,
        picks,
        admin: "auto",
        ...(direction ? { extras, studio: direction } : {}),
        ...(music ? { music: music.bed_id.slice("storage:".length), volume: percentForGain(music.gain_db) } : {}),
      },
      {
        pipeline,
        reviews,
        start: async (job, key) => {
          await tasks.trigger<typeof editVideoTask>("edit-video", job, { idempotencyKey: `${key}-${Date.now()}` });
        },
      },
    );
    return { ...outcome, chosen };
  },
});
