import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-page";
import { LiveProgress } from "@/components/progress/live-progress";
import { BeingMadeBar } from "@/components/progress/being-made-bar";
import { Card, CardContent } from "@/components/ui/card";
import { adminSection } from "@/lib/admin-sections";
import { requireAdmin } from "@/lib/auth";
import { canCancelVideo } from "@/lib/cancel-edit";
import { adminVideoProgress, listAdminVideos } from "@/lib/video-store";

const section = adminSection("/admin/videos");

export default function VideosPage() {
  return (
    <AdminPage title={section.label} description={section.about}>
      <VideoList />
    </AdminPage>
  );
}

// p4-b1: the newest 50 videos, each linking to its read-only page. The full list (filters, history) comes in Phase 5.
async function VideoList() {
  await requireAdmin();
  const videos = await listAdminVideos(50);
  // A thin bar with the real percent on every video still being made; every video is watched,
  // so one that finishes is announced.
  const all = (await Promise.all(videos.map(async (video) => ({ video, progress: await adminVideoProgress(video) })))).flatMap(
    ({ video, progress }) => (progress ? [{ video, progress }] : []),
  );
  const busy = all
    .filter(({ progress }) => progress.state === "running" || Boolean(progress.link))
    .map(({ video, progress }) => ({ id: video.id, title: `${video.post_title ?? "Video"} · ${video.brand_name ?? "Unknown client"}`, progress, cancel: canCancelVideo(video) ? ("video" as const) : undefined }));
  const watched = all.map(({ video, progress }) => ({
    id: video.id,
    label: `${video.post_title ?? "Video"} · ${video.brand_name ?? ""}`,
    state: progress.state,
    headline: progress.headline,
  }));
  if (videos.length === 0) {
    return <p className="text-muted-foreground text-sm">No videos yet.</p>;
  }
  return (
    <>
    <BeingMadeBar videos={busy} />
    <Card>
      <CardContent>
        <LiveProgress top items={watched} />
        <ul className="divide-border divide-y text-sm">
          {videos.map((video) => (
            <li key={video.id} className="flex flex-wrap justify-between gap-2 py-1.5">
              <div className="min-w-0">
                <Link href={`/admin/videos/${video.id}`} className="underline">
                  {video.post_title ?? (video.kind === "likeness_test" ? "Likeness test" : "Post video")}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {video.brand_name ?? "Unknown client"} · {video.status}
                  {video.late_heygen_video_id ? " · late HeyGen id saved" : ""}
                </p>
              </div>
              <span className="text-muted-foreground">{new Date(video.created_at).toISOString().slice(0, 10)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
    </>
  );
}
