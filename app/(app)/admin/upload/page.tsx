import { AdminPage } from "@/components/admin/admin-page";
import { faceSettingsOf, withSignedPreviews } from "@/lib/template-edit";
import { UploadCard, type UploadCardData } from "@/components/admin/upload-card";
import { UploadForm } from "@/components/admin/upload-form";
import { BeingMadeBar } from "@/components/progress/being-made-bar";
import { LiveProgress } from "@/components/progress/live-progress";
import { requireAdmin } from "@/lib/auth";
import { isLocalDemoMode } from "@/lib/config";
import { leftInWords, secondsLeft } from "@/lib/edit-progress";
import { percentForGain } from "@/lib/music-levels";
import { listTracks } from "@/lib/music-store";
import type { Progress } from "@/lib/progress";
import { RETENTION, UPLOAD_EDIT } from "@/lib/qa/config";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import { sceneRows } from "@/lib/qa/revision";
import { daysLeft, downloadName, isBusy, isCancelled, UPLOAD_BRAND, type UploadMeta } from "@/lib/uploads/meta";
import { listUploads, videoLink } from "@/lib/uploads/store";
import { getEditProgress } from "@/lib/video-store";

export default function UploadPage() {
  return (
    <AdminPage title="Upload & Edit" description={`Upload a recording and download it edited. Videos delete themselves after ${RETENTION.upload_days} days.`}>
      <Uploads />
    </AdminPage>
  );
}

const STEPS = ["Upload", "Listening", "Editing", "Ready"] as const;

async function progressOf(meta: UploadMeta): Promise<Progress> {
  const at = (current: number, state: Progress["state"], headline: string, percent?: number): Progress => ({ steps: STEPS, current, state, headline, ...(percent === undefined ? {} : { percent }) });
  const stopped = (meta.status === "preparing" || meta.status === "editing") && !isBusy(meta);
  if (stopped) return at(2, "failed", "The edit stopped before it finished");
  if (isCancelled(meta)) return meta.status === "ready" ? at(3, "done", "Ready to download") : at(2, "failed", "Cancelled");
  switch (meta.status) {
    case "uploading":
      return at(0, "waiting", "The file has not arrived yet");
    case "queued":
      return at(1, "running", "Waiting to start", 2);
    case "preparing":
      return at(1, "running", "Preparing the video and listening to the words", 6);
    case "editing": {
      const edit = await getEditProgress(UPLOAD_BRAND, meta.id);
      const percent = Math.max(8, edit?.percent ?? 8);
      const left = edit ? leftInWords(secondsLeft(edit)) : "";
      return at(2, "running", `Editing · ${percent}%${left ? ` · ${left}` : ""}`, percent);
    }
    case "ready":
      return at(3, "done", "Ready to download");
    default:
      return at(2, "failed", "The edit failed");
  }
}

async function cardOf(meta: UploadMeta, progress: Progress): Promise<UploadCardData> {
  const manifest = editManifestSchema.safeParse(meta.edit_manifest);
  const plan = manifest.success ? manifest.data.scene_plan : null;
  const bed = manifest.success ? manifest.data.music : null;
  const [playUrl, downloadUrl, voiceUrl] = await Promise.all([
    meta.final_path ? videoLink(meta.final_path) : null,
    meta.final_path ? videoLink(meta.final_path, downloadName(meta.title)) : null,
    meta.final_path && meta.raw_path ? videoLink(meta.raw_path) : null,
  ]);
  return {
    id: meta.id,
    title: meta.title,
    status: progress.state === "failed" && meta.status !== "failed" ? "failed" : meta.status,
    headline: progress.headline,
    error: meta.error,
    daysLeft: daysLeft(meta.created_at),
    words: meta.display_text,
    busy: isBusy(meta) || meta.status === "queued",
    finalPath: meta.final_path,
    playUrl,
    downloadUrl,
    voiceUrl,
    scenes: plan ? sceneRows(plan) : null,
    // A template video: only its music can be changed here; its look through "Change the look".
    onTemplate: Boolean(manifest.success && manifest.data.template_plan),
    face: manifest.success && manifest.data.template_plan ? await withSignedPreviews(faceSettingsOf(manifest.data.template_plan), (p) => videoLink(p)) : null,
    look: { template: meta.template, personName: meta.person_name ?? "", personRole: meta.person_role ?? "", colour: meta.colour, background: meta.background },
    music: bed ? { name: bed.bed_id.startsWith("storage:") ? bed.bed_id.slice("storage:".length) : null, percent: percentForGain(bed.gain_db) } : null,
  };
}

async function Uploads() {
  await requireAdmin();
  if (isLocalDemoMode()) return <p className="text-muted-foreground text-sm">Uploads need the real database and storage.</p>;
  const [metas, tracks] = await Promise.all([listUploads(), listTracks().catch(() => [])]);
  const items = await Promise.all(
    metas.map(async (meta) => {
      const progress = await progressOf(meta);
      return { meta, progress, card: await cardOf(meta, progress) };
    }),
  );
  return (
    <div className="space-y-6">
      <BeingMadeBar videos={items.filter((i) => i.progress.state === "running").map((i) => ({ id: i.meta.id, title: i.meta.title, progress: i.progress, cancel: "upload" as const }))} />
      <LiveProgress top items={items.map((i) => ({ id: i.meta.id, label: i.meta.title, state: i.progress.state, headline: i.progress.headline }))} />
      <UploadForm maxMinutes={UPLOAD_EDIT.max_seconds / 60} />
      {items.length === 0 ? <p className="text-muted-foreground text-sm">No uploaded videos yet.</p> : null}
      {items.map((i) => (
        <UploadCard key={i.meta.id} item={i.card} tracks={tracks} />
      ))}
    </div>
  );
}
