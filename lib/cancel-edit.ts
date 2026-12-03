import type { RevisionStore } from "@/lib/qa/revision";
import { isCancelled, CANCELLED, type UploadMeta } from "@/lib/uploads/meta";

// The ✕ on the progress bar (owner, 3 Dec 2026). Cancelling first changes OUR record, so whatever
// the worker still does is refused (it may only save while the record is its own); stopping the
// worker itself is then best effort. A HeyGen render is never cancelled here: it is already paid.

/** A re-edit can be dropped (the finished video from before stays); a first edit cannot. */
export function canCancelVideo(video: { status: string; final_path?: string | null }): boolean {
  return (video.status === "rendered" || video.status === "editing") && Boolean(video.final_path);
}

const TOO_LATE = "It is already finished or cannot be cancelled now.";

export async function cancelUploadEdit(
  id: string,
  deps: { get: (id: string) => Promise<UploadMeta | null>; save: (meta: UploadMeta) => Promise<void>; stopRun: (run: string) => Promise<void> },
): Promise<{ ok: boolean; message: string }> {
  const meta = await deps.get(id);
  if (!meta || isCancelled(meta) || !["queued", "preparing", "editing"].includes(meta.status)) return { ok: false, message: TOO_LATE };
  const kept = Boolean(meta.final_path);
  await deps.save({ ...meta, status: kept ? "ready" : "failed", error: kept ? `${CANCELLED}. The video from before is kept.` : `${CANCELLED}.`, run: null, claimed_at: null });
  if (meta.run) await deps.stopRun(meta.run).catch(() => undefined);
  return { ok: true, message: kept ? "Cancelled. The video from before is kept." : "Cancelled. Press Try again to start it again." };
}

export async function cancelClientEdit(
  id: string,
  deps: { store: RevisionStore; stopRun: (run: string) => Promise<void> },
): Promise<{ ok: boolean; message: string }> {
  const ctx = await deps.store.getGateContext(id);
  if (!ctx || !canCancelVideo(ctx.video)) return { ok: false, message: TOO_LATE };
  // Only while it is still being edited: a run that finished a moment ago wins.
  if (!(await deps.store.moveVideo(ctx.video.id, "team_review", ["rendered", "editing"], null))) return { ok: false, message: TOO_LATE };
  await deps.store.setPostStatus(ctx.video.post_id, "team_review", "Re-edit cancelled by the team.");
  if (ctx.video.edit_run_id) await deps.stopRun(ctx.video.edit_run_id).catch(() => undefined);
  return { ok: true, message: "Cancelled. The video from before is back in the QA queue." };
}
