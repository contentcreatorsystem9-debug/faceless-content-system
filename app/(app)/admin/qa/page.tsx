import { listTracks } from "@/lib/music-store";
import { AdminPage } from "@/components/admin/admin-page";
import { QueueItemView } from "@/components/admin/qa-queue-item";
import { adminSection } from "@/lib/admin-sections";
import { requireAdmin } from "@/lib/auth";
import { canCancelVideo } from "@/lib/cancel-edit";
import { LiveProgress } from "@/components/progress/live-progress";
import { BeingMadeBar } from "@/components/progress/being-made-bar";
import { listBeingMade, listQueue } from "@/lib/qa/queue-store";
import { adminVideoProgress } from "@/lib/video-store";
import { editAnywayAction, previewRevisionAction, reviewVideoAction, startRevisionAction } from "./actions";
import { pickNewBrollAction } from "./broll-actions";

const section = adminSection("/admin/qa");

// p5-b3: Gate 6. Every post video in team_review (sent by Gates 3-5 after their one fix, a crash,
// or the human-review rules of Gate 5), oldest first.
export default function QaQueuePage() {
  return (
    <AdminPage title={section.label} description={section.about}>
      <Queue />
    </AdminPage>
  );
}

async function Queue() {
  await requireAdmin();
  const [items, making] = await Promise.all([listQueue(), listBeingMade()]);
  // Music to choose from on a re-edit; the page works without it.
  const tracks = await listTracks().catch(() => []);
  const busy = (await Promise.all(making.map(async (video) => ({ video, progress: await adminVideoProgress(video) })))).flatMap(
    ({ video, progress }) => (progress ? [{ video, progress }] : []),
  );
  const live = (
    <>
      <BeingMadeBar videos={busy.map(({ video, progress }) => ({ id: video.id, title: video.title, progress, cancel: canCancelVideo(video) ? ("video" as const) : undefined }))} />
      {/* Videos in the queue are watched too, so one that finishes says so. */}
      <LiveProgress
        top
        items={[
          ...busy.map(({ video, progress }) => ({ id: video.id, label: video.title, state: progress.state, headline: progress.headline })),
          ...items.map((item) => ({
            id: item.id,
            label: `${item.post?.title ?? "Video"} · ${item.brand?.name ?? "Unknown client"}`,
            state: "waiting" as const,
            headline: "Video is ready for your check in the QA queue",
          })),
        ]}
      />
    </>
  );
  if (items.length === 0) {
    return (
      <div className="space-y-6">
        {live}
        <p className="text-muted-foreground text-sm">Nothing waiting. Every checked video has gone on.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {live}
      <p className="text-muted-foreground text-sm">
        {items.length} video{items.length === 1 ? "" : "s"} waiting, oldest first.
      </p>
      {items.map((item) => (
        <QueueItemView key={item.id} item={item} action={reviewVideoAction} preview={previewRevisionAction} start={startRevisionAction} tracks={tracks} editAnyway={editAnywayAction.bind(null, item.id)} chooseAgain={pickNewBrollAction.bind(null, item.id)} />
      ))}
    </div>
  );
}
