import "server-only";
import { parseAdminEmails } from "@/lib/admin";
import { assertMockAllowed, getSiteUrl, isMockEmail } from "@/lib/config";
import { sendResendEmail } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";

// Audit fix 30 (and 28): tell the team when a client asks for something
// (Redo, plan/script/profile change). One email per admin in ADMIN_EMAILS,
// saved in email_outbox (kind client_request) and sent through Resend unless
// MOCK_EMAIL is on. It never fails the client's action: a problem is only
// logged (the request is already in the admin inbox either way).

export type AdminAlert = { brandId: string; subject: string; lines: string[] };

export type AdminNotifyDeps = {
  adminEmails?: string;
  mock?: boolean;
  insert(row: { brand_id: string; to_email: string; subject: string; body: string; status: "mocked" | "queued" }): Promise<string>;
  markStatus(id: string, status: "sent" | "failed"): Promise<void>;
  send(input: { to: string; subject: string; body: string }): Promise<void>;
};

export function alertBody(alert: AdminAlert): string {
  return [...alert.lines, "", `Open the client: ${getSiteUrl()}/admin/clients/${alert.brandId}`].join("\n");
}

/** Returns how many admin emails were sent (or mocked). Never throws. */
export async function notifyAdmins(alert: AdminAlert, deps: AdminNotifyDeps = supabaseNotifyDeps()): Promise<number> {
  let done = 0;
  try {
    const mock = deps.mock ?? isMockEmail();
    if (mock) assertMockAllowed("MOCK_EMAIL");
    const body = alertBody(alert);
    for (const to of parseAdminEmails(deps.adminEmails ?? process.env.ADMIN_EMAILS)) {
      const id = await deps.insert({ brand_id: alert.brandId, to_email: to, subject: alert.subject, body, status: mock ? "mocked" : "queued" });
      if (mock) {
        done++;
        continue;
      }
      try {
        await deps.send({ to, subject: alert.subject, body });
        await deps.markStatus(id, "sent");
        done++;
      } catch (error) {
        await deps.markStatus(id, "failed").catch(() => null);
        console.error("[notify] admin alert email failed:", error instanceof Error ? error.message : error);
      }
    }
  } catch (error) {
    console.error("[notify] admin alert not saved:", error instanceof Error ? error.message : error);
  }
  return done;
}

function supabaseNotifyDeps(): AdminNotifyDeps {
  const db = createAdminClient();
  return {
    async insert(row) {
      const { data, error } = await db.from("email_outbox").insert({ ...row, kind: "client_request" }).select("id").single();
      if (error || !data) throw new Error(error?.message ?? "no row returned");
      return data.id as string;
    },
    async markStatus(id, status) {
      const { error } = await db.from("email_outbox").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    send: sendResendEmail,
  };
}
