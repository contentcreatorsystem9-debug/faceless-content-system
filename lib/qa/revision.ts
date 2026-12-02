import type { RunTask } from "@/lib/qa/script-pipeline";
import { editManifestSchema, type EditManifest } from "@/lib/qa/edit-manifest";
import { editJobFor } from "@/lib/qa/edit-job";
import type { GateContext, PipelineStore } from "@/lib/qa/pipeline-types";
import { applyChanges, canChange, describeScene, type SceneChange, type ScenePlan } from "@/lib/scene-revision";
import { MUSIC_LEVELS, type MusicLevel } from "@/lib/music-levels";
import { PlainError } from "@/lib/plain-error";
import type { EditJob } from "@/lib/edit-flow";

// QA queue → "Re-edit" (owner, 2 Dec 2026). The team's comment (and any per-scene picks) become a
// change list they confirm; then the SAME HeyGen video is edited again with only those scenes
// changed. No HeyGen spend, no new plan slot. The edited video always comes back to the queue.
// A face, voice or lip problem cannot be edited away: that stays Reject → Make video.

export const NO_PLAN = "This video has no scene list (it was a plain edit), so it cannot be re-edited scene by scene. Reject it instead.";
export const NOT_IN_QUEUE = "This video is no longer waiting in the queue. Reload the page.";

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

async function queued(videoId: string, store: PipelineStore): Promise<{ ctx: GateContext; manifest: EditManifest; plan: ScenePlan }> {
  const ctx = await store.getGateContext(videoId);
  if (!ctx) throw new PlainError("Video not found.");
  if (ctx.video.status !== "team_review") throw new PlainError(NOT_IN_QUEUE);
  const parsed = editManifestSchema.safeParse(ctx.video.edit_manifest);
  const plan = parsed.success ? parsed.data.scene_plan : null;
  if (!parsed.success || !plan) throw new PlainError(NO_PLAN);
  return { ctx, manifest: parsed.data, plan };
}

export type Proposal = { changes: SceneChange[]; summary: string; cannot: string; music?: string; level?: MusicLevel };

/** What would change: the team's per-scene picks, plus what the AI reads in their comment. */
export async function proposeRevision(
  input: { videoId: string; comment: string; picked: SceneChange[]; music?: string; level?: MusicLevel },
  deps: { store: PipelineStore; run: RunTask },
): Promise<Proposal> {
  const comment = input.comment.trim().slice(0, MAX_COMMENT);
  if (!comment && input.picked.length === 0 && !input.music && !input.level) throw new PlainError("Write what should change, choose it next to a scene, or pick other music.");
  const { ctx, manifest, plan } = await queued(input.videoId, deps.store);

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
  return { changes, summary: read.summary, cannot, ...(input.music ? { music: input.music } : {}), ...(input.level ? { level: input.level } : {}) };
}

/** Starts the re-edit. `start` triggers the edit task; if that fails the video goes back to the queue. */
export async function startRevision(
  input: { videoId: string; changes: SceneChange[]; comment: string; summary: string; admin: string; music?: string; level?: MusicLevel },
  deps: { store: PipelineStore; start: (job: EditJob, key: string) => Promise<void>; now?: () => Date },
): Promise<{ revision: number }> {
  if (input.changes.length === 0 && !input.music && !input.level) throw new PlainError("There is nothing to change.");
  const { ctx, manifest, plan } = await queued(input.videoId, deps.store);
  const changed = applyChanges(plan, input.changes);
  const revision = (manifest.revision ?? 0) + 1;
  const base = editJobFor(ctx);
  const job: EditJob = {
    ...base,
    sceneRenderer: "remotion",
    ...(input.music ? { musicName: input.music } : {}),
    ...(input.level ? { musicGainDb: MUSIC_LEVELS[input.level].gain_db } : {}),
    savedPlan: changed.plan,
    revision,
    revisions: [
      ...(manifest.revisions ?? []),
      { comment: input.comment.trim().slice(0, MAX_COMMENT), summary: input.summary.slice(0, 600), by: input.admin, at: (deps.now ?? (() => new Date()))().toISOString() },
    ].slice(-10),
    avoidBrollClips: [...new Set([...(base.avoidBrollClips ?? []), ...changed.avoid])].slice(-20),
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
