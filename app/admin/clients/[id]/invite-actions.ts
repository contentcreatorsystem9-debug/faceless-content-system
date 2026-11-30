"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { inviteClient, inviteMessage } from "@/lib/client-invite";
import { getSiteUrl } from "@/lib/config";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Admin → client → "Invite client". All rules live in lib/client-invite.ts.
export async function inviteClientAction(brandId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  if (!UUID.test(brandId)) return { status: "error", message: "Client not found." };

  try {
    const db = createAdminClient();
    const result = await inviteClient(brandId, formData.get("email"), {
      async getBrand(id) {
        const { data, error } = await db.from("brands").select("id, owner_id").eq("id", id).maybeSingle();
        if (error) throw error;
        return data as { id: string; owner_id: string } | null;
      },
      async getProfile(id) {
        const { data, error } = await db.from("profiles").select("id, email").eq("id", id).maybeSingle();
        if (error) throw error;
        return data as { id: string; email: string } | null;
      },
      async findProfileByEmail(email) {
        const { data, error } = await db.from("profiles").select("id, email").eq("email", email).limit(1).maybeSingle();
        if (error) throw error;
        return data as { id: string; email: string } | null;
      },
      async inviteUser(email) {
        const { data, error } = await db.auth.admin.inviteUserByEmail(email, {
          redirectTo: `${getSiteUrl()}/auth/callback?next=${encodeURIComponent("/dashboard")}`,
        });
        if (error) throw error;
        if (!data.user) throw new Error("No invited user returned.");
        return data.user.id;
      },
      async saveCustomerProfile(id, email) {
        // Keeps the brand's owner foreign key valid even if the sign-up trigger is late.
        const { error } = await db.from("profiles").upsert({ id, email, role: "customer" }, { onConflict: "id", ignoreDuplicates: true });
        if (error) throw error;
      },
      async linkBrand(id, ownerId, email) {
        const { error } = await db.from("brands").update({ owner_id: ownerId, contact_email: email }).eq("id", id);
        if (error) throw error;
      },
    });
    revalidatePath(`/admin/clients/${brandId}`);
    return { status: "ok", message: inviteMessage(result) };
  } catch (error) {
    if (error instanceof PlainError) return { status: "error", message: error.message };
    console.error("[admin] client invite failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: "The invite could not be sent. Check the email provider and try again." };
  }
}
