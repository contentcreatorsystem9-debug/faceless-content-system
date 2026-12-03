import "server-only";
import { notifyClient, notifyVideoReady } from "@/lib/admin-notify";
import { requestDoneEmail } from "@/lib/client-request-emails";
import { createAdminClient } from "@/lib/supabase/admin";

// The team's side of "Suggest changes". SECRET key: only after requireAdmin().

/** The open change request of each of these posts (post id → saved message). */
export async function openVideoChanges(postIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (postIds.length === 0) return out;
  const { data, error } = await createAdminClient()
    .from("client_feedback")
    .select("post_id, message")
    .eq("kind", "video_changes")
    .eq("status", "open")
    .in("post_id", postIds)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load the client's change requests: ${error.message}`);
  for (const row of data ?? []) out.set(row.post_id as string, (row.message as string | null) ?? "");
  return out;
}

/**
 * A video was approved in the QA queue. If it was one the client asked to change, the request is
 * closed and they are told it was updated; else the usual "new video" email. Never throws.
 */
export async function tellClientVideoApproved(videoId: string, brandId: string, adminEmail: string): Promise<void> {
  try {
    const db = createAdminClient();
    const { data: video } = await db.from("videos").select("post_id, post:posts(title)").eq("id", videoId).maybeSingle();
    if (video?.post_id) {
      const now = new Date().toISOString();
      const closed = await db
        .from("client_feedback")
        .update({ status: "resolved", resolved_at: now, resolved_by: adminEmail, notified_at: now })
        .eq("post_id", video.post_id)
        .eq("kind", "video_changes")
        .eq("status", "open")
        .select("message");
      if (closed.error) throw new Error(closed.error.message);
      if (closed.data.length > 0) {
        const post = video.post as { title: string } | { title: string }[] | null;
        const title = (Array.isArray(post) ? post[0]?.title : post?.title) ?? null;
        const email = requestDoneEmail("video_changes", title, null);
        if (email) await notifyClient({ brandId, ...email });
        return;
      }
    }
  } catch (error) {
    console.error("[admin] could not close the change request:", error instanceof Error ? error.message : error);
  }
  await notifyVideoReady(brandId);
}
