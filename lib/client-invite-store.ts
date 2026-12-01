import "server-only";
import { emailInvite } from "@/lib/auth-links";
import { inviteClient, type InviteResult } from "@/lib/client-invite";
import { getSiteUrl, isMockEmail } from "@/lib/config";
import { resendReady } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";

// The Supabase side of lib/client-invite.ts (rules and tests live there). Call only after
// requireAdmin(): it uses the secret key. Shared by Admin → client → "Invite client" and
// Admin → New client → "Send the form to the client".
/** next: where the invite link lands (the brand form for "Send the form to the client"). */
export async function inviteClientWithSupabase(brandId: string, rawEmail: unknown, next = "/dashboard"): Promise<InviteResult> {
  const db = createAdminClient();
  return inviteClient(brandId, rawEmail, {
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
      // Our own email (Resend) when it really sends; else Supabase's invite email.
      if (resendReady(isMockEmail())) return emailInvite(email, next);
      const { data, error } = await db.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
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
}
