"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { resolveClientFeedback } from "@/lib/client-feedback-store";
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
    if (brandId) revalidatePath(`/admin/clients/${brandId}`);
    return { status: "ok", message: "Marked as resolved." };
  } catch (error) {
    console.error("[admin] resolve request failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "Something went wrong. Please try again in a minute." };
  }
}
