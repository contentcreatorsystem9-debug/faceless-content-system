import { logAdminError } from "@/lib/admin-errors";
import { cleanupStrayRunFiles, type CleanupStore, type RunFileStorage } from "@/lib/edit-cleanup";
import { RETENTION } from "@/lib/qa/config";
import { isBusy, isExpired, type UploadMeta } from "@/lib/uploads/meta";

// The daily auto-delete (the owner approved this list on 3 Dec 2026):
//   deleted after 7 days — unused copies left by re-edits, and everything of an Upload & Edit video;
//   NEVER deleted here — a client's current finished video, the raw file of a video (re-edits need
//   it), consent recordings, music.
// It only ever calls the two things below, so nothing else can be reached from it.

export type RetentionResult = { uploads_removed: number; old_copies_removed: number; failed: number };

export async function runRetention(deps: {
  listUploads: () => Promise<UploadMeta[]>;
  removeUpload: (id: string) => Promise<void>;
  store: CleanupStore;
  storage: RunFileStorage;
  now?: () => Date;
}): Promise<RetentionResult> {
  const now = deps.now ?? (() => new Date());
  const result: RetentionResult = { uploads_removed: 0, old_copies_removed: 0, failed: 0 };
  try {
    for (const upload of await deps.listUploads()) {
      if (!isExpired(upload.created_at, now().getTime()) || isBusy(upload, now().getTime())) continue;
      try {
        await deps.removeUpload(upload.id);
        result.uploads_removed++;
      } catch (error) {
        result.failed++;
        logAdminError("[retention] could not delete an upload", { id: upload.id }, error);
      }
    }
  } catch (error) {
    result.failed++;
    logAdminError("[retention] could not list uploads", {}, error);
  }
  const copies = await cleanupStrayRunFiles({ store: deps.store, storage: deps.storage, now, minAgeS: RETENTION.old_copy_days * 86_400 });
  result.old_copies_removed = copies.removed.length;
  result.failed += copies.failed;
  console.info(`[retention] uploads=${result.uploads_removed} old_copies=${result.old_copies_removed} failed=${result.failed}`);
  return result;
}
