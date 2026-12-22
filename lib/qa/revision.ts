import { isStudioTemplate } from "@/lib/templates";
import type { RunTask } from "@/lib/qa/script-pipeline";
import type { WordFix } from "@/lib/word-fix";
import type { CardFix } from "@/lib/card-fix";
import type { BrollFix } from "@/lib/template-edit";
import type { FaceChange, LookChange } from "@/lib/qa/revision-form";
import { editManifestSchema, type EditManifest } from "@/lib/qa/edit-manifest";
import { editJobFor } from "@/lib/qa/edit-job";
import type { GateContext, PipelineStore } from "@/lib/qa/pipeline-types";

/** All a re-edit needs; Upload & Edit gives its own (lib/uploads/store.ts). */
export type RevisionStore = Pick<PipelineStore, "getGateContext" | "moveVideo" | "setPostStatus">;
import { applyChanges, canChange, describeScene, type SceneChange, type ScenePlan } from "@/lib/scene-revision";
import { gainForPercent } from "@/lib/music-levels";
import { PlainError } from "@/lib/plain-error";
import type { EditJob } from "@/lib/edit-flow";
import { applyBrollFixes, brollParts, withCardSearches } from "@/lib/broll-renew";

// QA queue → "Re-edit" (owner, 2 Dec 2026). The team's comment (and any per-scene picks) become a
// change list they confirm; then the SAME HeyGen video is edited again with only those scenes
// changed. No HeyGen spend, no new plan slot. The edited video always comes back to the queue.
// A face, voice or lip problem cannot be edited away: that stays Reject → Make video.

export const NO_PLAN = "This video has no scene list (it was a plain edit), so it cannot be re-edited scene by scene. Reject it instead.";
export const NOT_IN_QUEUE = "This video is no longer waiting in the queue. Reload the page.";
/** A video drawn on a template (lib/broll-review.ts): its clips change through Pick new B-roll. */
export const TEMPLATE_MUSIC_ONLY = "This video is on a template: change its clips with “Pick new B-roll”. Here you can change only the music.";

const MAX_COMMENT = 600;

export type SceneRow = { n: number; start_s: number; end_s: number; shows: string };

/** The scenes as the team sees them. */
export function sceneRows(plan: ScenePlan): SceneRow[] {
  return plan.scenes.map((scene, i) => ({ n: i + 1, start_s: scene.start_s, end_s: scene.end_s, shows: describeScene(scene) }));
}

const saidDuring = (manifest: EditManifest, from: number, to: number) =>
  manifest.captions
    .flatMap((page) => page.lines.flat())
    .filter((word) => word.start_s >= from - 0.05 && word.start_s < to - 0.05)
    .map((word) => word.text)
    .join(" ")
    .slice(0, 400);

/** plan null = a template video (music only); a plain edit has neither and is refused. */
async function queued(videoId: string, store: RevisionStore): Promise<{ ctx: GateContext; manifest: EditManifest; plan: ScenePlan | null }> {
  const ctx = await store.getGateContext(videoId);
  if (!ctx) throw new PlainError("Video not found.");
  if (ctx.video.status !== "team_review") throw new PlainError(NOT_IN_QUEUE);
  const parsed = editManifestSchema.safeParse(ctx.video.edit_manifest);
  if (!parsed.success) throw new PlainError(NO_PLAN);
  const plan = parsed.data.scene_plan ?? null;
  if (!plan && !parsed.data.template_plan) throw new PlainError(NO_PLAN);
  return { ctx, manifest: parsed.data, plan };
}

/** volume: the percent on the music slider (lib/music-levels.ts). */
export type Proposal = { changes: SceneChange[]; summary: string; cannot: string; music?: string; volume?: number };

/** What would change: the team's per-scene picks, plus what the AI reads in their comment. */
export async function proposeRevision(
  input: { videoId: string; comment: string; picked: SceneChange[]; music?: string; volume?: number },
  deps: { store: RevisionStore; run: RunTask },
): Promise<Proposal> {
  const comment = input.comment.trim().slice(0, MAX_COMMENT);
  if (!comment && input.picked.length === 0 && !input.music && !input.volume) throw new PlainError("Write what should change, choose it next to a scene, or pick other music.");
  const { ctx, manifest, plan } = await queued(input.videoId, deps.store);
  if (!plan) {
    if (comment || input.picked.length > 0) throw new PlainError(TEMPLATE_MUSIC_ONLY);
    return { changes: [], summary: "Music change", cannot: "", ...(input.music ? { music: input.music } : {}), ...(input.volume ? { volume: input.volume } : {}) };
  }

  let read: Proposal = { changes: [], summary: "", cannot: "" };
  if (comment) {
    read = await deps.run("revision_notes", {
      brand: ctx.brand,
      input: {
        comment,
        scenes: sceneRows(plan).map((row) => ({
          n: row.n,
          from_s: Math.round(row.start_s * 10) / 10,
          to_s: Math.round(row.end_s * 10) / 10,
          shows: row.shows,
          said: saidDuring(manifest, row.start_s, row.end_s),
        })),
      },
    });
  }
  // A pick next to a scene beats what the AI read for that scene.
  const pickedScenes = new Set(input.picked.map((c) => c.scene));
  const asked = [...read.changes.filter((c) => !pickedScenes.has(c.scene)), ...input.picked].sort((a, b) => a.scene - b.scene);
  // Never promise a change the editor would silently skip (the opening and the closing card).
  const changes = asked.filter((c) => canChange(plan, c));
  const skipped = asked.filter((c) => c.scene <= plan.scenes.length && !canChange(plan, c)).map((c) => c.scene);
  const cannot = [read.cannot, skipped.length > 0 ? `Scene ${skipped.join(", ")} (opening or closing card) cannot be replaced.` : ""].filter(Boolean).join(" ");
  return { changes, summary: read.summary, cannot, ...(input.music ? { music: input.music } : {}), ...(input.volume ? { volume: input.volume } : {}) };
}

export const FACE_TEMPLATE_ONLY = "The face position can be changed only on a template video.";
export const WORDS_STUDIO_ONLY = "Words on screen can be changed only on a Studio Pop or Black Studio video.";
export const CARDS_STUDIO_ONLY = "Cards on screen can be changed only on a Studio Pop or Black Studio video.";
export const LOOK_TEMPLATE_ONLY = "The colour can be changed only for a video made on a template.";
export const LOOK_PHOTO = "A new photo is added in the client’s Video template (or in “Change the look” for an upload). Here choose one of the other backgrounds.";
export const LOOK_APPLIED = "New colours applied. The video is being drawn again (a few minutes), with the same clips, words and music. No AI and no HeyGen.";
export const NEW_BROLL_TEMPLATE_ONLY = "New B-roll can be picked only for a video made on a template.";
export const NO_BROLL_PARTS = "This video has no parts that show B-roll, so there is nothing to pick again.";

/** Starts the re-edit. `start` triggers the edit task; if that fails the video goes back to the queue. */
export async function startRevision(
  input: {
    videoId: string;
    changes: SceneChange[];
    comment: string;
    summary: string;
    admin: string;
    music?: string;
    volume?: number;
    face?: FaceChange;
    /** "Words on screen" (Studio Pop): every part's hand fix; [] = back to the automatic places. */
    words?: WordFix[];
    /** "Cards on screen" (Studio Pop): every part's hand fix; [] = back to the system's choice. */
    cards?: CardFix[];
    /** "Pick new B-roll" (Upload & Edit): new pictures for every part that shows B-roll; the rest stays. */
    renew?: "all";
    /** "B-roll per scene" (every template): a new clip or no clip for single parts. */
    broll?: BrollFix[];
    /** "Colour and background" (every template): the same video, clips and words in other colours. */
    look?: LookChange;
  },
  deps: {
    store: RevisionStore;
    start: (job: EditJob, key: string) => Promise<void>;
    now?: () => Date;
  },
): Promise<{ revision: number }> {
  if (input.changes.length === 0 && !input.music && !input.volume && !input.face && !input.words && !input.cards && !input.renew && !input.look && !input.broll?.length) throw new PlainError("There is nothing to change.");
  const { ctx, manifest, plan } = await queued(input.videoId, deps.store);
  if (!plan && input.changes.length > 0) throw new PlainError(TEMPLATE_MUSIC_ONLY);
  // A template video keeps its template plan (editJobFor); only the music changes.
  const changed = plan ? applyChanges(plan, input.changes) : { plan: null, avoid: [] as string[] };
  const revision = (manifest.revision ?? 0) + 1;
  const base = editJobFor(ctx);
  // The face section (owner, 11 Dec 2026): only a template video has face shapes to place.
  if (input.face && !base.templatePlan) throw new PlainError(FACE_TEMPLATE_ONLY);
  // The words box (owner, 18 Dec 2026): only Studio Pop draws the big words this way.
  const studio = base.templatePlan ? isStudioTemplate(base.templatePlan.template) : false;
  if (input.words && !studio) throw new PlainError(WORDS_STUDIO_ONLY);
  if (input.cards && !studio) throw new PlainError(CARDS_STUDIO_ONLY);
  if (input.look && !base.templatePlan) throw new PlainError(LOOK_TEMPLATE_ONLY);
  // This box offers no photo upload: only the photo the video already has may stay.
  const photo = input.look?.background?.kind === "photo" ? input.look.background.photo : null;
  if (photo && photo !== base.templatePlan?.background?.photo) throw new PlainError(LOOK_PHOTO);
  const withFace =
    input.face && base.templatePlan
      ? {
          ...base.templatePlan,
          face_adjust: input.face.adjust,
          no_circle: input.face.noCircle,
        }
      : base.templatePlan;
  const withWords = input.words && withFace ? { ...withFace, word_fixes: input.words } : withFace;
  const withCards = input.cards && withWords ? withCardSearches({ ...withWords, card_fixes: input.cards }) : withWords;
  // "Pick new B-roll": every B-roll part gets new pictures (lib/broll-renew.ts, in the edit).
  if (input.renew && !withCards) throw new PlainError(NEW_BROLL_TEMPLATE_ONLY);
  const renewParts = input.renew && withCards ? brollParts(withCards) : [];
  if (input.renew && renewParts.length === 0) throw new PlainError(NO_BROLL_PARTS);
  const renewed = withCards && renewParts.length > 0 ? { ...withCards, renew_parts: renewParts } : withCards;
  if (input.broll?.length && !renewed) throw new PlainError(NEW_BROLL_TEMPLATE_ONLY);
  const withBroll = renewed && input.broll?.length ? applyBrollFixes(renewed, input.broll) : renewed;
  // The colour of this one video; the brand's own colour (Video template) is not touched.
  const templatePlan =
    withBroll && input.look
      ? { ...withBroll, colour: input.look.colour, ...(studio && input.look.background !== undefined ? { background: input.look.background } : {}) }
      : withBroll;
  const job: EditJob = {
    ...base,
    sceneRenderer: "remotion",
    ...(input.music ? { musicName: input.music } : {}),
    ...(input.volume ? { musicGainDb: gainForPercent(input.volume) } : {}),
    ...(changed.plan ? { savedPlan: changed.plan } : {}),
    ...(templatePlan ? { templatePlan } : {}),
    revision,
    revisions: [
      ...(manifest.revisions ?? []),
      { comment: input.comment.trim().slice(0, MAX_COMMENT), summary: input.summary.slice(0, 600), by: input.admin, at: (deps.now ?? (() => new Date()))().toISOString() },
    ].slice(-10),
    avoidBrollClips: [...new Set([...(base.avoidBrollClips ?? []), ...changed.avoid])].slice(-20),
    // Only the music or its volume: keep the picture, mix the sound again (about a minute).
    ...(input.changes.length === 0 && !input.face && !input.words && !input.cards && !input.renew && !input.look && !input.broll?.length && ctx.video.final_path && manifest.music ? { audioOnly: { fromPath: ctx.video.final_path, manifest } } : {}),
  };

  // Only one click wins: the video leaves the queue before the task is started.
  if (!(await deps.store.moveVideo(ctx.video.id, "rendered", ["team_review"], null))) throw new PlainError(NOT_IN_QUEUE);
  try {
    await deps.store.setPostStatus(ctx.video.post_id, "editing", null);
    await deps.start(job, `edit-${ctx.video.id}-rev${revision}`);
  } catch (error) {
    await deps.store.moveVideo(ctx.video.id, "team_review", ["rendered"], "The re-edit could not be started.");
    await deps.store.setPostStatus(ctx.video.post_id, "team_review", "The re-edit could not be started.");
    throw new PlainError("The re-edit could not be started. Check that background jobs are running, then try again.", { cause: error });
  }
  return { revision };
}

/**
 * QA queue → "Sound is fine, edit it" (owner, 5 Dec 2026). Gate 3 (audio) can fail a good render:
 * speech-to-text skips fast Roman Urdu, or the length estimate is off. Then the video waits in the
 * queue as a RAW render and the only choice was Reject (a new paid HeyGen video). After an admin has
 * listened to the whole render, this sends the SAME render to the editor; Gates 4 and 5 still run
 * and the edited video comes back to the queue like any other. No HeyGen spend, no plan slot.
 */
export const EDIT_ANYWAY_HAS_EDIT = "This video already has an edit. Use the re-edit box, or Approve / Reject.";

export async function startEditAnyway(
  input: { videoId: string; admin: string },
  deps: { store: RevisionStore; start: (job: EditJob, key: string) => Promise<void> },
): Promise<void> {
  const ctx = await deps.store.getGateContext(input.videoId);
  if (!ctx) throw new PlainError("Video not found.");
  if (ctx.video.status !== "team_review") throw new PlainError(NOT_IN_QUEUE);
  if (!ctx.video.raw_path) throw new PlainError("This video has no render file to edit.");
  if (ctx.video.final_path) throw new PlainError(EDIT_ANYWAY_HAS_EDIT);
  const job = editJobFor(ctx);
  // Only one click wins: the video leaves the queue before the task is started.
  if (!(await deps.store.moveVideo(ctx.video.id, "rendered", ["team_review"], null))) throw new PlainError(NOT_IN_QUEUE);
  try {
    await deps.store.setPostStatus(ctx.video.post_id, "editing", null);
    await deps.start(job, `edit-${ctx.video.id}-anyway`);
    console.info(`[qa] edit started without the audio check by ${input.admin} for video ${ctx.video.id}`);
  } catch (error) {
    await deps.store.moveVideo(ctx.video.id, "team_review", ["rendered"], "The edit could not be started.");
    await deps.store.setPostStatus(ctx.video.post_id, "team_review", "The edit could not be started.");
    throw new PlainError("The edit could not be started. Check that background jobs are running, then try again.", { cause: error });
  }
}
