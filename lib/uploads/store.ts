import "server-only";
import type { EditStore, EditVideoRow } from "@/lib/edit-flow";
import { progressPath } from "@/lib/edit-progress";
import type { EditManifest } from "@/lib/qa/edit-manifest";
import type { GateContext } from "@/lib/qa/pipeline-types";
import type { RevisionStore } from "@/lib/qa/revision";
import { EDIT } from "@/lib/qa/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { VIDEO_BUCKET } from "@/lib/video-store";
import { isBusy, metaPath, sourcePath, UPLOAD_BRAND, uploadMetaSchema, type UploadMeta } from "@/lib/uploads/meta";
import { ctaOf, hookOf, UPLOAD_CONTEXT } from "@/lib/uploads/script";

// Storage for Upload & Edit. SECRET key: only after requireAdmin() or inside a background task.
// Sources go to the private `assets` bucket (it takes any video type); everything the editor makes
// goes to the private `videos` bucket in the same folders client videos use.

export const SOURCE_BUCKET = "assets";
const SOURCE_FOLDER = "uploads-src";

const db = () => createAdminClient();
const videos = () => db().storage.from(VIDEO_BUCKET);
const sources = () => db().storage.from(SOURCE_BUCKET);

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`[uploads] ${what}: ${error?.message ?? "no data"}`);
}

export async function saveUpload(meta: UploadMeta): Promise<void> {
  const { error } = await videos().upload(metaPath(meta.id), JSON.stringify(uploadMetaSchema.parse(meta)), {
    contentType: "application/json",
    cacheControl: "0",
    upsert: true,
  });
  if (error) fail("save", error);
}

export async function getUpload(id: string): Promise<UploadMeta | null> {
  // A new address every time: storage may otherwise hand out the old record for about a minute
  // after it changed, and a cancelled edit would still look like it is running.
  const { data, error } = await videos().download(metaPath(id), { cacheNonce: `${Date.now()}` }, { cache: "no-store" });
  if (error || !data) return null;
  const parsed = uploadMetaSchema.safeParse(JSON.parse(await data.text()));
  return parsed.success ? parsed.data : null;
}

/** Newest first. */
export async function listUploads(): Promise<UploadMeta[]> {
  const { data, error } = await videos().list("uploads", { limit: 200 });
  if (error) fail("list", error);
  const ids = (data ?? []).map((f) => f.name.replace(/\.json$/, "")).filter((name) => /^[0-9a-f-]{36}$/.test(name));
  const all = await Promise.all(ids.map((id) => getUpload(id).catch(() => null)));
  return all.filter((m): m is UploadMeta => m !== null).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** A link the browser can PUT the file to (the file never passes through our server). */
export async function sourceUploadLink(id: string, extension: string): Promise<{ path: string; url: string }> {
  const path = sourcePath(id, extension);
  const { data, error } = await sources().createSignedUploadUrl(path);
  if (error || !data) fail("upload link", error);
  return { path, url: data.signedUrl };
}

export async function sourceExists(meta: Pick<UploadMeta, "id" | "source_path">): Promise<boolean> {
  const { data, error } = await sources().list(SOURCE_FOLDER, { search: meta.id, limit: 5 });
  if (error) fail("find the file", error);
  return (data ?? []).some((f) => `${SOURCE_FOLDER}/${f.name}` === meta.source_path);
}

export async function sourceDownloadLink(path: string, seconds = 3600): Promise<string> {
  const { data, error } = await sources().createSignedUrl(path, seconds);
  if (error || !data) fail("source link", error);
  return data.signedUrl;
}

/** A short link to a file the editor made; `download` makes the browser save it under that name. */
export async function videoLink(path: string, download?: string, seconds = 600): Promise<string | null> {
  const { data, error } = await videos().createSignedUrl(path, seconds, download ? { download } : undefined);
  return error || !data ? null : data.signedUrl;
}

/** Everything of one upload. Permanent. */
export async function removeUpload(id: string): Promise<void> {
  const runs = `final/${UPLOAD_BRAND}/${id}/runs`;
  const { data: files, error } = await videos().list(runs, { limit: 1000 });
  if (error) fail("list the finished files", error);
  // The QA boxes' preview pictures (lib/studio-preview.ts previewPathFor).
  const previewFolder = `final/${UPLOAD_BRAND}/${id}/previews`;
  const { data: previewFiles } = await videos().list(previewFolder, { limit: 1000 });
  // Its Studio Pop background photo too (each upload sends its own photo to backgrounds/uploads/).
  const photo = (await getUpload(id))?.background?.photo;
  const paths = [
    ...(files ?? []).map((f) => `${runs}/${f.name}`),
    ...(previewFiles ?? []).map((f) => `${previewFolder}/${f.name}`),
    `raw/${UPLOAD_BRAND}/${id}.mp4`,
    progressPath(UPLOAD_BRAND, id),
    ...(photo?.startsWith("backgrounds/uploads/") ? [photo] : []),
  ];
  const removed = await videos().remove(paths);
  if (removed.error) fail("remove the videos", removed.error);
  const { data: source, error: sourceError } = await sources().list(SOURCE_FOLDER, { search: id, limit: 5 });
  if (sourceError) fail("find the file", sourceError);
  if (source && source.length > 0) {
    const gone = await sources().remove(source.map((f) => `${SOURCE_FOLDER}/${f.name}`));
    if (gone.error) fail("remove the file", gone.error);
  }
  // The record goes last: a failure above leaves it, so Delete can be pressed again.
  const record = await videos().remove([metaPath(id)]);
  if (record.error) fail("remove the record", record.error);
}

/** The editor's store for one upload (the same rules as a client video: one run at a time). */
export function uploadEditStore(): EditStore {
  const owned = async (id: string, run: string) => {
    const meta = await getUpload(id);
    return meta && meta.status === "editing" && meta.run === run ? meta : null;
  };
  return {
    async getVideo(id): Promise<EditVideoRow | null> {
      const meta = await getUpload(id);
      if (!meta) return null;
      const status = meta.status === "queued" || meta.status === "preparing" ? "rendered" : meta.status === "editing" ? "editing" : "ready";
      return { id, brand_id: UPLOAD_BRAND, kind: "post", status, raw_path: meta.raw_path, final_path: meta.final_path, transcript: meta.transcript, error: meta.error, ai_label: false, watermark: false };
    },
    async startEdit(id, run) {
      const meta = await getUpload(id);
      if (!meta?.raw_path) return false;
      const stale = !meta.claimed_at || Date.now() - Date.parse(meta.claimed_at) > EDIT.claim_stale_s * 4000;
      const free = meta.status === "queued" || meta.status === "preparing" || (meta.status === "editing" && (meta.run === run || stale));
      if (!free) return false;
      await saveUpload({ ...meta, status: "editing", run, claimed_at: new Date().toISOString(), error: null });
      return true;
    },
    async saveTranscript(id, run, transcript) {
      const meta = await owned(id, run);
      if (!meta) return false;
      await saveUpload({ ...meta, transcript });
      return true;
    },
    async finishEdit(id, run, patch) {
      const meta = await owned(id, run);
      if (!meta) return false;
      // A failed change keeps the finished video that was there.
      const finalPath = patch.final_path ?? meta.final_path;
      await saveUpload({
        ...meta,
        status: finalPath ? "ready" : "failed",
        final_path: finalPath,
        error: patch.error,
        ...(patch.edit_manifest ? { edit_manifest: patch.edit_manifest } : {}),
        run: null,
        claimed_at: null,
      });
      return true;
    },
    async setPostStatusForVideo() {
      // No post behind an upload.
    },
    async recentStudioLooks(id) {
      // Uploads have no brand: the last five other uploads stand in for it.
      const recent = (await listUploads()).filter((m) => m.id !== id && m.edit_manifest).slice(0, 5);
      return recent.map((m) => (m.edit_manifest as { template_plan?: { studio?: { looks?: unknown } } }).template_plan?.studio?.looks).filter((l) => l !== undefined);
    },
  };
}

/** What the shared re-edit code (lib/qa/revision.ts) sees for an upload. */
export function uploadContext(meta: UploadMeta): GateContext {
  const text = meta.display_text ?? "";
  return {
    video: {
      id: meta.id,
      brand_id: UPLOAD_BRAND,
      post_id: meta.id,
      script_id: meta.id,
      kind: "post",
      // A finished upload can be changed, like a video waiting in the QA queue.
      status: meta.status === "ready" ? "team_review" : "editing",
      attempt: 1,
      raw_path: meta.raw_path,
      final_path: meta.final_path,
      duration_s: null,
      transcript: meta.transcript,
      ai_label: false,
      watermark: false,
      counts_toward_plan: false,
      edit_manifest: meta.edit_manifest as EditManifest | null,
      qa_fix_note: null,
      edit_run_id: meta.run,
    },
    script: {
      id: meta.id,
      post_id: meta.id,
      display_text: text,
      spoken_text: text,
      hook: hookOf(text),
      cta: ctaOf(text),
      est_seconds: 0,
      edit_plan: { broll_moments: [], emphasis_words: [], beats: [] },
      broll_keywords: [],
    },
    post: { id: meta.id, status: meta.status, format: "story" },
    brand: { ...UPLOAD_CONTEXT, name: "" },
    personName: null,
    dictionary: [],
    maxSeconds: 180,
  };
}

export function uploadRevisionStore(): RevisionStore {
  return {
    async getGateContext(id) {
      const meta = await getUpload(id);
      return meta ? uploadContext(meta) : null;
    },
    async moveVideo(id, to, _from, error) {
      const meta = await getUpload(id);
      if (!meta) return false;
      // "rendered" = a change starts (only from a finished video); "team_review" = it could not start.
      if (to === "rendered") {
        if (meta.status !== "ready" || isBusy(meta)) return false;
        await saveUpload({ ...meta, status: "queued", error: null });
        return true;
      }
      await saveUpload({ ...meta, status: meta.final_path ? "ready" : "failed", error: error ?? meta.error });
      return true;
    },
    async setPostStatus() {},
  };
}
