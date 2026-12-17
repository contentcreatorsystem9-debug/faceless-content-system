import type { StockCard } from "@/lib/broll";
import { alignWords } from "@/lib/captions";
import type { EditJob } from "@/lib/edit-flow";
import { gainForPercent } from "@/lib/music-levels";
import { PlainError } from "@/lib/plain-error";
import { editJobFor } from "@/lib/qa/edit-job";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import type { PipelineStore } from "@/lib/qa/pipeline-types";
import type { ClaudeImage } from "@/lib/claude";
import type { Director } from "@/lib/scene-director";
import { timeBeats } from "@/lib/scene-timing";
import { STUDIO_MAX_MEDIA } from "@/lib/studio-blocks";
import type { StudioDirection } from "@/lib/studio-director";
import type { CardSearch } from "@/lib/stock-cards";
import { transcriptSchema } from "@/lib/stt";
import { kitNameForBrand } from "@/lib/style-kits";
import { draftParts, templatePlanSchema, type TemplatePartDraft, type TemplatePlan } from "@/lib/template-edit";
import { isStudioTemplate, isTemplateId, normaliseHex, type TemplateId } from "@/lib/templates";
import { parseBackground } from "@/lib/studio-background";

// Template B-roll (owner, 7 Dec 2026; automatic since 11 Dec 2026: "no person picks the B-roll").
// For a client with a template, after the audio check passes (task broll-search):
//   1. prepareBrollReview: the scene director splits the FINAL script into parts; every middle part
//      gets a stock search, and up to 6 videos + 4 photos are OFFERED (previews only, nothing
//      downloaded). Saved in broll_reviews; the video waits in audio_qa.
//   2. autoPicks: the AI looks at the preview pictures (3 at a time, at most 2 rounds per part) and
//      keeps the first one that fits the words; nothing fits (or the check fails) → "None": that
//      part gets a design over the speaker (icon, keyword, big number). Never an unchecked clip.
//   3. startTemplateEdit: the edit starts with exactly those choices.
// From the QA queue, "Pick new B-roll" (reopenBrollReview, then broll-search again) runs it all
// again and avoids the clips the last edit used. No HeyGen spend and no plan slot anywhere here.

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
  /** chosen → waiting (the edit could not start, or Pick new B-roll). Choices are kept. */
  reopen(videoId: string): Promise<boolean>;
}

export type PrepareDeps = {
  pipeline: Pick<PipelineStore, "getGateContext">;
  reviews: BrollReviewStore;
  search: CardSearch;
  director?: Director;
};

export const BROLL_REVIEW_ERRORS = {
  gone: "This video is no longer waiting for B-roll.",
  taken: "Someone already started this edit. Reload the page.",
  no_review: "This video has no B-roll list. Reload the page.",
  not_template: "This video was not made on a template, so it has no B-roll list.",
  bad_pick: "One of the choices is no longer on the list.",
} as const;

/** The statuses a video may wait in for its B-roll: audio_qa (first time and again; rendered from older rows). */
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

/** Step 1. Returns "waiting" when the parts and offers are saved, or why there are none. */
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
  // No usable parts: the whole video is one part on the speaker (nothing to choose, the edit still works).
  beats ??= [{ role: "hook" as const, start_s: 0, end_s: durationS }];

  const drafts = draftParts({ beats, words, emphasis: ctx.script.edit_plan.emphasis_words, backups });
  const scenes: ReviewScene[] = [];
  for (const draft of drafts) {
    scenes.push({ ...draft, candidates: draft.search ? await offersFor(deps.search, draft.search, draft.backup) : [] });
  }
  await deps.reviews.save({ video_id: videoId, brand_id: ctx.video.brand_id, template, scenes });
  return { status: "waiting", parts: scenes.length, offered: scenes.reduce((n, s) => n + s.candidates.length, 0) };
}

export type AutoPickDeps = {
  director: Pick<Director, "pick">;
  /** A small copy of an offer's preview picture (lib/stock-cards.ts loadCardPreview). */
  loadPreview: (card: StockCard) => Promise<ClaudeImage>;
};

/** How many offers per part the AI may look at, and how many at once. */
const PICK_ROUND = 3;
const PICK_MAX = 6;
const PICK_MAX_STUDIO = 9;

/**
 * Step 2: part number → the offer id the AI chose, or null (a design). Videos are looked at
 * before photos (the offers come in that order); a clip is used at most once per video; `avoid`
 * holds the clips of the last edit (Pick new B-roll). Sample clips (MOCK_PEXELS) have no picture:
 * the first one is taken.
 */
export async function autoPicks(
  review: Pick<BrollReviewRow, "scenes">,
  deps: AutoPickDeps,
  avoid: ReadonlySet<string> = new Set(),
  /** Studio Pop: filled with the OTHER offers that also fitted each part (part number → ids, best first). */
  extras?: Record<string, string[]>,
): Promise<Record<string, string | null>> {
  const picks: Record<string, string | null> = {};
  const used = new Set<string>();
  for (const scene of review.scenes) {
    if (scene.role !== "point") continue;
    picks[String(scene.n)] = null;
    // Studio Pop shows 2 to 4 pictures a part (owner, 18 Dec 2026), so it may look at a third round.
    const offers = scene.candidates.filter((c) => !avoid.has(c.id) && !used.has(c.id)).slice(0, extras ? PICK_MAX_STUDIO : PICK_MAX);
    const sample = offers.find((c) => c.id.startsWith("mock:"));
    if (sample) {
      picks[String(scene.n)] = sample.id;
      used.add(sample.id);
      if (extras) {
        const more = offers.filter((c) => c.id.startsWith("mock:") && !used.has(c.id)).slice(0, STUDIO_MAX_MEDIA - 1);
        more.forEach((c) => used.add(c.id));
        if (more.length > 0) extras[String(scene.n)] = more.map((c) => c.id);
      }
      continue;
    }
    // Studio Pop wants up to 3 more fitting pictures per part, so it may look at the second round too.
    const enough = () => !!picks[String(scene.n)] && (!extras || (extras[String(scene.n)]?.length ?? 0) >= STUDIO_MAX_MEDIA - 1);
    for (let from = 0; from < offers.length && !enough(); from += PICK_ROUND) {
      const shown: { card: StockCard; image: ClaudeImage }[] = [];
      for (const card of offers.slice(from, from + PICK_ROUND)) {
        try {
          shown.push({ card, image: await deps.loadPreview(card) });
        } catch (error) {
          console.warn(`[broll-review] preview of ${card.id} not loaded: ${error instanceof Error ? error.message.slice(0, 120) : "failed"}`);
        }
      }
      if (shown.length === 0) continue;
      let fits: number[] = [];
      try {
        fits = await deps.director.pick({ line: scene.line, search: scene.search ?? "", images: shown.map((s) => s.image) });
      } catch (error) {
        console.warn(`[broll-review] picture check failed for part ${scene.n}: ${error instanceof Error ? error.message.slice(0, 160) : "failed"}`);
      }
      const fitting = fits.map((n) => shown[n - 1]?.card).filter((c): c is StockCard => !!c && !used.has(c.id));
      for (const card of fitting) {
        if (!picks[String(scene.n)]) picks[String(scene.n)] = card.id;
        else if (extras && (extras[String(scene.n)] ??= []).length < STUDIO_MAX_MEDIA - 1) extras[String(scene.n)]!.push(card.id);
        else continue;
        used.add(card.id);
      }
    }
  }
  return picks;
}

/** The plan the editor draws: each part with the chosen offer (null = a design), and for Studio Pop the other fitting offers. */
export function planFromChoices(
  review: Pick<BrollReviewRow, "template" | "scenes">,
  choices: Record<string, StockCard | null>,
  extras: Record<string, string[]> = {},
): TemplatePlan {
  return templatePlanSchema.parse({
    template: review.template,
    parts: review.scenes.map(({ candidates, ...part }) => {
      const media = part.role === "point" ? (choices[String(part.n)] ?? null) : null;
      const more = media ? (extras[String(part.n)] ?? []).flatMap((id) => candidates.filter((c) => c.id === id)).slice(0, STUDIO_MAX_MEDIA - 1) : [];
      return { ...part, media, ...(more.length > 0 ? { more_media: more } : {}) };
    }),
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

/** Step 3: the edit starts with these picks. One start wins; if the task cannot start, the list waits again.
 *  music: a track name from Storage assets/music/ (none = picked for you); volume: a percent (lib/music-levels.ts).
 *  admin: who started it ("auto" for the automatic pick). */
export async function startTemplateEdit(
  input: {
    videoId: string;
    picks: Record<string, string | null>;
    admin: string;
    music?: string;
    volume?: number;
    /** Studio Pop: the other fitting offers per part, and the blocks chosen for it (lib/studio-plan.ts). */
    extras?: Record<string, string[]>;
    studio?: StudioDirection;
  },
  deps: StartDeps,
): Promise<void> {
  const review = await deps.reviews.get(input.videoId);
  if (!review) throw new PlainError(BROLL_REVIEW_ERRORS.no_review);
  if (review.status !== "waiting") throw new PlainError(BROLL_REVIEW_ERRORS.taken);
  const ctx = await deps.pipeline.getGateContext(input.videoId);
  if (!ctx || !(WAITING_STATUSES as readonly string[]).includes(ctx.video.status)) throw new PlainError(BROLL_REVIEW_ERRORS.gone);
  if (!ctx.video.raw_path) throw new PlainError("This video has no render file to edit.");
  const choices = choicesFrom(review, input.picks);
  // The brand's colour as it is NOW (the client or the team may have changed it since the last video).
  const colour = normaliseHex(ctx.brand?.video_colour);
  // Studio Pop's background, also as it is NOW (owner, 16 Dec 2026).
  const background = isStudioTemplate(review.template) ? parseBackground(ctx.brand?.video_background) : null;
  const plan = {
    ...planFromChoices(review, choices, input.extras),
    ...(input.studio ? { studio: input.studio } : {}),
    ...(colour ? { colour } : {}),
    ...(background ? { background } : {}),
  };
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
 * QA queue → "Pick new B-roll": a finished template video leaves the queue and waits in audio_qa
 * again; the caller then starts broll-search with again = true. Only one click wins.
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
