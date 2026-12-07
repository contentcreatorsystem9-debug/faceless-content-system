import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { BrollPicker } from "@/components/admin/broll-picker";
import { requireAdmin } from "@/lib/auth";
import { createBrollReviewStore } from "@/lib/broll-review-store";
import { percentForGain } from "@/lib/music-levels";
import { listTracks } from "@/lib/music-store";
import { editManifestSchema } from "@/lib/qa/edit-manifest";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { VIDEO_TEMPLATES } from "@/lib/templates";
import { createVideoFiles } from "@/lib/video-store";
import { makeEditAction, searchAgainAction } from "../actions";

// Admin → Choose B-roll → one video: the parts of the script with the offered clips and photos.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function BrollVideoPage({ params }: PageProps<"/admin/broll/[id]">) {
  return (
    <AdminPage title="Choose B-roll">
      <p className="text-sm">
        <Link href="/admin/broll" className="text-muted-foreground hover:underline">
          ← All videos waiting
        </Link>
      </p>
      <Picker params={params} />
    </AdminPage>
  );
}

async function Picker({ params }: Pick<PageProps<"/admin/broll/[id]">, "params">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const review = await createBrollReviewStore().get(id);
  if (!review) notFound();
  const ctx = await createPipelineStore().getGateContext(id);
  const post = ctx ? await createAdminClient().from("posts").select("title").eq("id", ctx.post.id).maybeSingle() : null;
  const title = (post?.data as { title?: string } | null)?.title ?? null;
  const header = (
    <div className="space-y-1">
      <p className="text-lg font-semibold">{title ?? "Video"}</p>
      <p className="text-sm">{ctx?.brand.name ?? "Client"}</p>
      <p className="text-muted-foreground text-sm">
        Template: {VIDEO_TEMPLATES[review.template].name} · {review.scenes.length} parts
      </p>
    </div>
  );
  if (review.status !== "waiting") {
    return (
      <div className="space-y-3">
        {header}
        <p className="text-sm">
          The edit was started{review.decided_by ? ` by ${review.decided_by}` : ""}. The finished video comes to the{" "}
          <Link href="/admin/qa" className="underline">
            QA queue
          </Link>
          , where “Choose B-roll again” brings it back here.
        </p>
      </div>
    );
  }
  // Music box: the tracks, the raw render for the preview, and the last edit's music (choose again).
  const tracks = await listTracks().catch(() => []);
  const voiceUrl = ctx?.video.raw_path ? await createVideoFiles().signedUrl(ctx.video.raw_path, 900).catch(() => null) : null;
  const manifest = editManifestSchema.safeParse(ctx?.video.edit_manifest);
  const last = manifest.success ? manifest.data.music : undefined;
  const music = last
    ? { name: last.bed_id.startsWith("storage:") ? last.bed_id.slice("storage:".length) : null, percent: percentForGain(last.gain_db) }
    : null;
  const chosen = Object.fromEntries(Object.entries(review.choices).map(([part, card]) => [part, card?.id ?? null]));
  return (
    <div className="space-y-4">
      {header}
      <BrollPicker scenes={review.scenes} chosen={chosen} search={searchAgainAction.bind(null, id)} make={makeEditAction.bind(null, id)} tracks={tracks} voiceUrl={voiceUrl} music={music} />
    </div>
  );
}
