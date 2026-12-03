"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { notifyClient } from "@/lib/admin-notify";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";

// Admin → client → "Client steps": the team decides when the client is told that something is
// ready. Sending the profile also opens it for the client's Approve (brands.profile_sent_at).

const uuid = z.string().uuid();
const NO_EMAIL = "Saved, but the client has no email yet: invite them first (Client access).";

export async function sendProfileToClientAction(brandId: string): Promise<ActionState> {
  await requireAdmin();
  if (!uuid.safeParse(brandId).success) return { status: "error", message: "Client not found." };
  try {
    const db = createAdminClient();
    const { data: brand, error } = await db.from("brands").select("id, profile_md").eq("id", brandId).maybeSingle();
    if (error) throw error;
    if (!brand) return { status: "error", message: "Client not found." };
    if (!brand.profile_md) return { status: "error", message: "Write the profile first (Write profile), then send it." };
    const saved = await db.from("brands").update({ profile_sent_at: new Date().toISOString(), profile_approved_at: null }).eq("id", brandId);
    if (saved.error) throw saved.error;
    const emailed = await notifyClient({
      brandId,
      subject: "Your brand profile is ready to review",
      lines: ["Your content team has written your brand profile: how you sound, who you talk to and your content pillars.", "Please read it, then approve it or tell us what to change."],
      path: "/dashboard/brand",
    });
    // This email also tells the client that their profile change requests are done.
    if (emailed) await markProfileRequestsNotified(brandId);
    revalidatePath(`/admin/clients/${brandId}`);
    revalidatePath(`/admin/clients/${brandId}/profile`);
    revalidatePath(`/admin/clients/${brandId}/requests`);
    return emailed ? { status: "ok", message: "Profile sent. The client got an email and can approve it." } : { status: "ok", message: NO_EMAIL };
  } catch (error) {
    logAdminError("[admin] send profile failed", { brandId }, error);
    return { status: "error", message: "Couldn't send the profile. Please try again." };
  }
}

/** Resolved profile change requests not yet emailed count as told by the Send profile email (never throws). */
async function markProfileRequestsNotified(brandId: string): Promise<void> {
  try {
    const { error } = await createAdminClient()
      .from("client_feedback")
      .update({ notified_at: new Date().toISOString() })
      .eq("brand_id", brandId)
      .eq("kind", "profile_change")
      .eq("status", "resolved")
      .is("notified_at", null);
    if (error) throw new Error(error.message);
  } catch (error) {
    logAdminError("[admin] could not record the profile request email", { brandId }, error);
  }
}

const READY_EMAILS = {
  plan: {
    subject: "Your content plan is ready",
    lines: ["Your content plan for the coming weeks is ready.", "Please look through the topics, then approve the plan or ask for a change on any post."],
    path: "/dashboard/calendar",
  },
  scripts: {
    subject: "New scripts are ready for your review",
    lines: ["New video scripts are ready.", "Please read them, then approve each one or tell us what to change."],
    path: "/dashboard/scripts",
  },
} as const;

export async function emailClientReadyAction(brandId: string, what: "plan" | "scripts"): Promise<ActionState> {
  await requireAdmin();
  if (!uuid.safeParse(brandId).success || !(what in READY_EMAILS)) return { status: "error", message: "Client not found." };
  try {
    const db = createAdminClient();
    const status = what === "plan" ? ["planned", "scripting", "script_review"] : ["script_review"];
    const { count, error } = await db.from("posts").select("id", { count: "exact", head: true }).eq("brand_id", brandId).in("status", status);
    if (error) throw error;
    if (!count) return { status: "error", message: what === "plan" ? "There is no plan to show yet: press Plan next 4 weeks first." : "No scripts are waiting for the client's review yet." };
    const email = READY_EMAILS[what];
    const things = `${count} ${what === "plan" ? "post" : "script"}${count === 1 ? "" : "s"}`;
    const emailed = await notifyClient({ brandId, subject: email.subject, lines: [...email.lines, "", `${things} to look at.`], path: email.path });
    return emailed ? { status: "ok", message: `Email sent to the client (${things}).` } : { status: "error", message: "The client has no email yet: invite them first (Client access)." };
  } catch (error) {
    logAdminError("[admin] client ready email failed", { brandId, what }, error);
    return { status: "error", message: "Couldn't send the email. Please try again." };
  }
}
