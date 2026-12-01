import "server-only";
import { parseAdminEmails } from "@/lib/admin";
import { isMockEmail } from "@/lib/config";
import type { PublicFormDeps } from "@/lib/public-forms";
import { resendReady, sendResendEmail } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";

/** The real database and email behind the public forms. */
export function publicFormDeps(): PublicFormDeps {
  const db = createAdminClient();
  return {
    async insertWaitlist(row) {
      const { error } = await db.from("waitlist_signups").insert(row);
      if (!error) return "created";
      if (error.code === "23505") return "duplicate";
      throw new Error(error.message);
    },
    async insertContact(row) {
      const { error } = await db.from("contact_messages").insert(row);
      if (error) throw new Error(error.message);
    },
    async recentCount(table, sinceIso) {
      const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).gte("created_at", sinceIso);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async sendMail(mail) {
      // Same rules as every other email: mock mode or no Resend key means nothing is sent.
      if (!resendReady(isMockEmail())) return;
      await sendResendEmail(mail);
    },
    adminEmails: parseAdminEmails(process.env.ADMIN_EMAILS),
  };
}
