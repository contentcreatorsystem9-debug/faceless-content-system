"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { inviteMessage } from "@/lib/client-invite";
import { inviteClientWithSupabase } from "@/lib/client-invite-store";
import { PlainError, type ActionState } from "@/lib/plain-error";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Admin → client → "Invite client". All rules live in lib/client-invite.ts.
export async function inviteClientAction(brandId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!UUID.test(brandId)) return { status: "error", message: "Client not found." };

  try {
    const result = await inviteClientWithSupabase(brandId, formData.get("email"));
    revalidatePath(`/admin/clients/${brandId}`);
    return { status: "ok", message: inviteMessage(result) };
  } catch (error) {
    if (error instanceof PlainError) return { status: "error", message: error.message };
    console.error("[admin] client invite failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "The invite could not be sent. Check the email provider and try again." };
  }
}
