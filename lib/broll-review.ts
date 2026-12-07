import type { StockCard } from "@/lib/broll";
import { alignWords } from "@/lib/captions";
import type { EditJob } from "@/lib/edit-flow";
import { gainForPercent } from "@/lib/music-levels";
import { PlainError } from "@/lib/plain-error";
import { editJobFor } from "@/lib/qa/edit-job";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import type { PipelineStore } from "@/lib/qa/pipeline-types";
import type { Director } from "@/lib/scene-director";
import { timeBeats } from "@/lib/scene-timing";
import type { CardSearch } from "@/lib/stock-cards";
import { transcriptSchema } from "@/lib/stt";
import { kitNameForBrand } from "@/lib/style-kits";
import { draftParts, templatePlanSchema, type TemplatePartDraft, type TemplatePlan } from "@/lib/template-edit";
import { isTemplateId, type TemplateId } from "@/lib/templates";

// Choose B-roll (owner, 7 Dec 2026). For a client with a template, after the audio check passes:
//   1. prepareBrollReview: the scene director splits the FINAL script into parts; every middle part
//      gets a stock search, and up to 6 videos + 4 photos are OFFERED (previews only: nothing is
//      downloaded, no AI looks at pictures). Saved in broll_reviews; the video waits in audio_qa.
//   2. An admin (Admin → Choose B-roll) picks one offer per part, or "None" (that part gets a design
//      over the speaker: icon, keyword, big number), or searches again with their own words.
//   3. startTemplateEdit: the edit starts with exactly those choices (one click wins).
// From the QA queue, "Choose B-roll again" (reopenBrollReview) sends a finished template video back
// to step 2 with its last choices ticked. No HeyGen spend and no plan slot anywhere here.

export type ReviewScene = TemplatePartDraft & { candidates: StockCard[] };

export type BrollReviewRow = {
  video_id: string;
  brand_id: string;
  template: TemplateId;
  status: "waiting" | "chosen";
  scenes: ReviewScene[];
  /** Part number → the chosen offer, or null (a design instead). */
  choices: Record<string, StockCard | null>;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
};

export interface BrollReviewStore {
  get(videoId: string): Promise<BrollReviewRow | null>;
  /** A new review (or a fresh one over an old row): waiting, no choices. */
  save(row: { video_id: string; brand_id: string; template: TemplateId; scenes: ReviewScene[] }): Promise<void>;
  setScenes(videoId: string, scenes: ReviewScene[]): Promise<void>;
  /** waiting → chosen with these choices. False = it was not waiting (someone else was first). */
  claim(videoId: string, choices: Record<string, StockCard | null>, by: string): Promise<boolean>;
  /** chosen → waiting (the edit could not start, or Choose B-roll again). Choices are kept. */
  reopen(videoId: string): Promise<boolean>;
}

export type PrepareDeps = {
  pipeline: Pick<PipelineStore, "getGateContext">;
  reviews: BrollReviewStore;
  search: CardSearch;
  director?: Director;
};

export const BROLL_REVIEW_ERRORS = {
  gone: "This video is no longer waiting for B-roll. Reload the page.",
  taken: "Someone already started this edit. Reload the page.",
  no_review: "This video has no B-roll list. Reload the page.",
  not_template: "This video was not made on a template, so it has no B-roll list.",
  bad_pick: "One of the choices is no longer on the list. Reload the page and choose again.",
} as const;

/** The statuses a video may wait in for its B-roll choice: audio_qa (first time and again; rendered from older rows). */
export const WAITING_STATUSES = ["audio_qa", "rendered"] as const;

/** Offers for one search: videos first, then photos. A failed search is an empty list, never an error. */
export async function offersFor(search: CardSearch, words: string, backup: string | null): Promise<StockCard[]> {
  const ask = async (kind: "video" | "photo", keyword: string) =>
    search(keyword, kind).catch((error) => {
      console.warn(`[broll-review] ${kind} search failed: ${error instanceof Error ? error.message.slice(0, 160) : "failed"}`);
      return [] as StockCard[];
    });
  const first = [...(await ask("video", words)), ...(await ask("photo", words))];
  if (first.length > 0 || !backup) return first;
  return [...(await ask("video", backup)), ...(await ask("photo", backup))];
}

/** Step 1. Returns "waiting" when the admin now has a list, or why there is none. */
export async function prepareBrollReview(
  videoId: string,
  deps: PrepareDeps,
): Promise<{ status: "waiting"; parts: number; offered: number } | { status: "skipped"; why: string }> {
  const ctx = await deps.pipeline.getGateContext(videoId);
  if (!ctx) return { status: "skipped", why: "video not found" };
  const template = ctx.brand?.video_template;
  if (!isTemplateId(template)) return { status: "skipped", why: "the brand has no template" };
  if (!(WAITING_STATUSES as readonly string[]).includes(ctx.video.status)) return { status: "skipped", why: `it is ${ctx.video.status}` };
  const transcript = transcriptSchema.safeParse(ctx.video.transcript);
  if (!transcript.success) return { status: "skipped", why: "no transcript" };
  const words = alignWords(ctx.script.display_text, transcript.data);
  const durationS = Math.max(transcript.data.duration_s, words.at(-1)?.end_s ?? 0);

  let beats = null;
  let backups: Record<string, string> = {};
  if (deps.director) {
    try {
      const plan = await deps.director.direct({
        displayText: ctx.script.display_text,
        hook: ctx.script.hook,
        cta: ctx.script.cta,
        format: ctx.post.format,
        durationS,
        styleKit: kitNameForBrand(ctx.brand ?? {}),
      });
      beats = timeBeats(plan.beats, words, durationS);
      if (beats) backups = plan.backups;
    } catch (error) {
      console.warn(`[broll-review] scene director failed for ${videoId}; using the script's parts: ${error instanceof Error ? error.message.slice(0, 160) : ""}`);
    }
  }
  beats ??= timeBeats(ctx.script.edit_plan.beats, words, durationS);
  // No usable parts: the whole video is one part on the speaker (nothing to choose, Make the edit still works).
  beats ??= [{ role: "hook" as const, start_s: 0, end_s: durationS }];

  const drafts = draftParts({ beats, words, emphasis: ctx.script.edit_plan.emphasis_words, backups });
  const scenes: ReviewScene[] = [];
  for (const draft of drafts) {
    scenes.push({ ...draft, candidates: draft.search ? await offersFor(deps.search, draft.search, draft.backup) : [] });
  }
  await deps.reviews.save({ video_id: videoId, brand_id: ctx.video.brand_id, template, scenes });
  return { status: "waiting", parts: scenes.length, offered: scenes.reduce((n, s) => n + s.candidates.length, 0) };
}

/** "Search again" for one part with the admin's own words (English works best). */
export async function searchAgain(
  input: { videoId: string; part: number; words: string },
  deps: { reviews: BrollReviewStore; search: CardSearch },
): Promise<number> {
  const words = input.words.trim().replace(/\s+/g, " ").slice(0, 120);
  if (words.length < 2) throw new PlainError("Write a few words to search for.");
  const review = await deps.reviews.get(input.videoId);
  if (!review) throw new PlainError(BROLL_REVIEW_ERRORS.no_review);
  if (review.status !== "waiting") throw new PlainError(BROLL_REVIEW_ERRORS.gone);
  const scene = review.scenes.find((s) => s.n === input.part);
  if (!scene || scene.role !== "point") throw new PlainError("That part shows the speaker; it has no B-roll.");
  const found = await offersFor(deps.search, words, null);
  if (found.length === 0) throw new PlainError(`Nothing was found for “${words}”. Try other words (English works best).`);
  await deps.reviews.setScenes(
    input.videoId,
    review.scenes.map((s) => (s.n === input.part ? { ...s, search: words, backup: null, candidates: found } : s)),
  );
  return found.length;
}

/** The plan the editor draws: each part with the chosen offer (null = a design). */
export function planFromChoices(review: Pick<BrollReviewRow, "template" | "scenes">, choices: Record<string, StockCard | null>): TemplatePlan {
  return templatePlanSchema.parse({
    template: review.template,
    parts: review.scenes.map(({ candidates: _offers, ...part }) => ({ ...part, media: part.role === "point" ? (choices[String(part.n)] ?? null) : null })),
  });
}

/** picks: part number → an offered card id, or null/"" for none. Every other part: none. */
export function choicesFrom(review: Pick<BrollReviewRow, "scenes">, picks: Record<string, string | null>): Record<string, StockCard | null> {
  const choices: Record<string, StockCard | null> = {};
  for (const scene of review.scenes) {
    if (scene.role !== "point") continue;
    const id = picks[String(scene.n)];
    if (!id) {
      choices[String(scene.n)] = null;
      continue;
    }
    const card = scene.candidates.find((c) => c.id === id);
    if (!card) throw new PlainError(BROLL_REVIEW_ERRORS.bad_pick);
    choices[String(scene.n)] = card;
  }
  return choices;
}

export type StartDeps = {
  pipeline: Pick<PipelineStore, "getGateContext" | "setPostStatus">;
  reviews: BrollReviewStore;
  start: (job: EditJob, key: string) => Promise<void>;
};

/** Step 3: "Make the edit". One click wins; if the task cannot start, the list waits again. */
/** music: a track name from Storage assets/music/ ("" / none = picked for you, or the last one on a
 *  "Choose B-roll again"); volume: the percent on the music slider (lib/music-levels.ts). */
export async function startTemplateEdit(
  input: { videoId: string; picks: Record<string, string | null>; admin: string; music?: string; volume?: number },
  deps: StartDeps,
): Promise<void> {
  const review = await deps.reviews.get(input.videoId);
  if (!review) throw new PlainError(BROLL_REVIEW_ERRORS.no_review);
  if (review.status !== "waiting") throw new PlainError(BROLL_REVIEW_ERRORS.taken);
  const ctx = await deps.pipeline.getGateContext(input.videoId);
  if (!ctx || !(WAITING_STATUSES as readonly string[]).includes(ctx.video.status)) throw new PlainError(BROLL_REVIEW_ERRORS.gone);
  if (!ctx.video.raw_path) throw new PlainError("This video has no render file to edit.");
  const choices = choicesFrom(review, input.picks);
  const plan = planFromChoices(review, choices);
  if (!(await deps.reviews.claim(input.videoId, choices, input.admin))) throw new PlainError(BROLL_REVIEW_ERRORS.taken);
  const job: EditJob = {
    ...editJobFor(ctx),
    sceneRenderer: "remotion",
    templatePlan: plan,
    savedPlan: null,
    ...(input.music ? { musicName: input.music } : {}),
    ...(input.volume ? { musicGainDb: gainForPercent(input.volume) } : {}),
  };
  try {
    await deps.pipeline.setPostStatus(ctx.video.post_id, "editing", null);
    await deps.start(job, `edit-${input.videoId}-broll`);
    console.info(`[broll-review] edit started by ${input.admin} for video ${input.videoId}: ${Object.values(choices).filter(Boolean).length} clips`);
  } catch (error) {
    await deps.reviews.reopen(input.videoId);
    throw new PlainError("The edit could not be started. Check that background jobs are running, then try again.", { cause: error });
  }
}

/**
 * QA queue → "Choose B-roll again": a finished template video goes back to the list with its last
 * choices ticked. Only one click wins (the video leaves the queue first).
 */
export async function reopenBrollReview(
  videoId: string,
  deps: { pipeline: Pick<PipelineStore, "getGateContext" | "moveVideo" | "setPostStatus">; reviews: BrollReviewStore },
): Promise<void> {
  const ctx = await deps.pipeline.getGateContext(videoId);
  if (!ctx) throw new PlainError("Video not found.");
  if (ctx.video.status !== "team_review") throw new PlainError("This video is no longer waiting in the queue. Reload the page.");
  const manifest = editManifestSchema.safeParse(ctx.video.edit_manifest);
  const review = await deps.reviews.get(videoId);
  if (!manifest.success || !manifest.data.template_plan || !review) throw new PlainError(BROLL_REVIEW_ERRORS.not_template);
  // Back to audio_qa, where a first-time video waits too: progress bars then say "checking / picking
  // pictures", not "rendering".
  if (!(await deps.pipeline.moveVideo(videoId, "audio_qa", ["team_review"], null))) throw new PlainError("This video is no longer waiting in the queue. Reload the page.");
  await deps.reviews.reopen(videoId);
  await deps.pipeline.setPostStatus(ctx.video.post_id, "audio_qa", null);
}
