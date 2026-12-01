"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { notifyClient } from "@/lib/admin-notify";
import { resolveClientFeedback, type ClientFeedbackKind } from "@/lib/client-feedback-store";
import { requestDoneEmail } from "@/lib/client-request-emails";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/plain-error";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Audit fix 28: Admin → "Resolve" on a client request. */
export async function resolveClientFeedbackAction(feedbackId: string, _previous: ActionState): Promise<ActionState> {
  const admin = await requireAdmin();
  if (!UUID.test(feedbackId)) return { status: "error", message: "Request not found." };
  try {
    const { resolved, brandId } = await resolveClientFeedback(feedbackId, admin.email || "unknown admin");
    if (!resolved) return { status: "error", message: "This request is already resolved." };
    revalidatePath("/admin");
    if (brandId) {
      revalidatePath(`/admin/clients/${brandId}`);
      revalidatePath(`/admin/clients/${brandId}/requests`);
    }
    return { status: "ok", message: "Marked as resolved." };
  } catch (error) {
    console.error("[admin] resolve request failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Something went wrong. Please try again in a minute." };
  }
}

/**
 * Admin → client → Requests → "Email client": tells the client their request is done. Only for a
 * resolved request that was not emailed yet; notified_at is claimed first so a double click sends
 * one email, and freed again when no email went out.
 */
export async function emailClientAboutRequestAction(feedbackId: string, _previous?: ActionState): Promise<ActionState> {
  await requireAdmin();
  if (!UUID.test(feedbackId)) return { status: "error", message: "Request not found." };
  const db = createAdminClient();
  try {
    const { data: row, error } = await db
      .from("client_feedback")
      .select("id, brand_id, kind, message, status, notified_at, posts(title)")
      .eq("id", feedbackId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return { status: "error", message: "Request not found." };
    if (row.status !== "resolved") return { status: "error", message: "Resolve the request first, then email the client." };
    if (row.notified_at) return { status: "error", message: "The client was already emailed about this request." };
    const posts = row.posts as { title: string } | { title: string }[] | null;
    const title = (Array.isArray(posts) ? posts[0]?.title : posts?.title) ?? null;
    const email = requestDoneEmail(row.kind as ClientFeedbackKind, title, (row.message as string | null) ?? null);
    if (!email) return { status: "error", message: "Approvals need no email." };

    const claim = await db.from("client_feedback").update({ notified_at: new Date().toISOString() }).eq("id", feedbackId).is("notified_at", null).select("id");
    if (claim.error) throw new Error(claim.error.message);
    if (!claim.data?.length) return { status: "error", message: "The client was already emailed about this request." };

    const emailed = await notifyClient({ brandId: row.brand_id as string, ...email });
    if (!emailed) {
      await db.from("client_feedback").update({ notified_at: null }).eq("id", feedbackId);
      return { status: "error", message: "The client has no email yet: invite them first (Overview → Client access)." };
    }
    revalidatePath(`/admin/clients/${row.brand_id as string}/requests`);
    return { status: "ok", message: "Email sent to the client." };
  } catch (error) {
    console.error("[admin] request email failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Couldn't send the email. Please try again in a minute." };
  }
}
