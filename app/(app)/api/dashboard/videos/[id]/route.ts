import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createVideoFiles } from "@/lib/video-store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND = () => NextResponse.json({ error: "Video not found." }, { status: 404 });

// Plays (or with ?download=1 downloads) one finished video through a 5-minute signed link.
// - A client: RLS + the customer column grants prove the video is theirs (only then is the
//   server-only final_path read).
// - Audit fix 32: an admin (e.g. previewing a client's portal) may open any finished post video.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("/dashboard/library");
  const { id } = await params;
  if (!UUID.test(id)) return NOT_FOUND();

  if (!user.isAdmin) {
    const db = await createClient();
    const { data: visibleVideo, error: visibleError } = await db.from("videos").select("id, status").eq("id", id).eq("status", "ready").maybeSingle();
    if (visibleError || !visibleVideo) return NOT_FOUND();
  }

  const { data: video, error } = await createAdminClient()
    .from("videos")
    .select("final_path, status, kind")
    .eq("id", id)
    .maybeSingle();
  if (error || !video?.final_path || video.status !== "ready" || video.kind !== "post") return NOT_FOUND();
  const download = request.nextUrl.searchParams.get("download") === "1";
  const url = await createVideoFiles().signedUrl(video.final_path, 300, download ? `video-${id.slice(0, 8)}.mp4` : undefined);
  return NextResponse.redirect(url);
}
