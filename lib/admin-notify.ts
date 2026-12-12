import "server-only";
import { parseAdminEmails } from "@/lib/admin";
import { clientEmailFor } from "@/lib/email-recipients";
import { assertMockAllowed, getSiteUrl, isMockEmail } from "@/lib/config";
import { renderEmailHtml } from "@/lib/email-template";
import { sendResendEmail } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailPersonalLine } from "@/lib/email-personal-line";

// Notification emails (audit fixes 28/30, extended 1 Dec 2026):
// - to the TEAM (every ADMIN_EMAILS address): client requests (kind client_request) and
//   other updates (kind admin_notice: form sent, clip uploaded, approvals);
// - to the CLIENT (kind client_notice): profile, plan, scripts or video ready.
// Each email is a row in email_outbox, then sent through Resend unless MOCK_EMAIL is on.
// They never fail the action that triggered them: a problem is only logged.
// While EMAIL_TEST_TO is set, every email lands in that one inbox (lib/resend.ts).

export type NoticeKind = "client_request" | "admin_notice" | "client_notice";
export type AdminAlert = { brandId: string; subject: string; lines: string[]; kind?: Exclude<NoticeKind, "client_notice"> };
export type ClientNotice = {
  brandId: string;
  subject: string;
  lines: string[];
  path: string;
  /** The client's own note, quoted in the email (for example on "your request is done"). */
  quote?: string | null;
  /** Button text; default "Open your dashboard". */
  buttonLabel?: string;
  /** Leave out the AI-written personal line (for example the "your data is deleted" email). */
  noPersonalLine?: boolean;
};

export type AdminNotifyDeps = {
  adminEmails?: string;
  mock?: boolean;
  insert(row: { brand_id: string; to_email: string; subject: string; body: string; status: "mocked" | "queued"; kind: NoticeKind }): Promise<string>;
  markStatus(id: string, status: "sent" | "failed"): Promise<void>;
  send(input: { to: string; subject: string; body: string; html?: string }): Promise<void>;
};

export type ClientNotifyDeps = AdminNotifyDeps & {
  /** The client's email (lib/email-recipients.ts clientEmailFor), or null when unknown. */
  clientEmail(brandId: string): Promise<string | null>;
  /** One warm AI-written sentence for this client and email, or null (lib/email-personal-line.ts). */
  personalLine?(brandId: string, notice: ClientNotice): Promise<string | null>;
};

export function alertBody(alert: AdminAlert): string {
  return [...alert.lines, "", `Open the client: ${getSiteUrl()}/admin/clients/${alert.brandId}`].join("\n");
}

export function clientNoticeBody(notice: ClientNotice, personal?: string | null): string {
  return [
    "Hi,",
    "",
    ...(personal ? [personal, ""] : []),
    ...notice.lines,
    ...(notice.quote ? ["", `Your note: "${notice.quote}"`] : []),
    "",
    `Open your dashboard: ${getSiteUrl()}${notice.path}`,
    "",
    "— Your content team",
  ].join("\n");
}

export function clientNoticeHtml(notice: ClientNotice, personal?: string | null): string {
  return renderEmailHtml({
    heading: notice.subject,
    personal,
    lines: notice.lines,
    quote: notice.quote ? { label: "Your note", text: notice.quote } : null,
    button: { label: notice.buttonLabel ?? "Open your dashboard", url: `${getSiteUrl()}${notice.path}` },
    preheader: notice.lines.find((line) => line.trim()) ?? notice.subject,
  });
}

export function alertHtml(alert: AdminAlert): string {
  return renderEmailHtml({
    heading: alert.subject,
    lines: alert.lines,
    button: { label: "Open the client", url: `${getSiteUrl()}/admin/clients/${alert.brandId}` },
    from: "Creator Tool · team",
    preheader: alert.lines.find((line) => line.trim()) ?? alert.subject,
  });
}

/** Saves the row, then sends it (unless mocked). Returns true when sent or mocked. Never throws. */
async function deliver(deps: AdminNotifyDeps, brandId: string, to: string, kind: NoticeKind, subject: string, body: string, html?: string): Promise<boolean> {
  const mock = deps.mock ?? isMockEmail();
  if (mock) assertMockAllowed("MOCK_EMAIL");
  const id = await deps.insert({ brand_id: brandId, to_email: to, subject, body, status: mock ? "mocked" : "queued", kind });
  if (mock) return true;
  try {
    await deps.send({ to, subject, body, ...(html ? { html } : {}) });
    await deps.markStatus(id, "sent");
    return true;
  } catch (error) {
    await deps.markStatus(id, "failed").catch(() => null);
    console.error(`[notify] ${kind} email failed:`, error instanceof Error ? error.message : error);
    return false;
  }
}

/** Returns how many admin emails were sent (or mocked). Never throws. */
export async function notifyAdmins(alert: AdminAlert, given?: AdminNotifyDeps): Promise<number> {
  let done = 0;
  try {
    const deps = given ?? supabaseNotifyDeps();
    const body = alertBody(alert);
    const html = alertHtml(alert);
    for (const to of parseAdminEmails(deps.adminEmails ?? process.env.ADMIN_EMAILS)) {
      if (await deliver(deps, alert.brandId, to, alert.kind ?? "client_request", alert.subject, body, html)) done++;
    }
  } catch (error) {
    console.error("[notify] admin alert not saved:", error instanceof Error ? error.message : error);
  }
  return done;
}

/**
 * Emails the client (kind client_notice). False when the client has no email yet (not invited)
 * or the email failed. Never throws.
 */
export async function notifyClient(notice: ClientNotice, given?: ClientNotifyDeps): Promise<boolean> {
  try {
    const deps = given ?? supabaseClientDeps();
    const to = await deps.clientEmail(notice.brandId);
    if (!to) return false;
    // The AI line is a nice extra: any problem (or a slow answer) just leaves it out.
    const personal = deps.personalLine && !notice.noPersonalLine ? await deps.personalLine(notice.brandId, notice).catch(() => null) : null;
    return await deliver(deps, notice.brandId, to, "client_notice", notice.subject, clientNoticeBody(notice, personal), clientNoticeHtml(notice, personal));
  } catch (error) {
    console.error("[notify] client email not saved:", error instanceof Error ? error.message : error);
    return false;
  }
}

function supabaseNotifyDeps(): AdminNotifyDeps {
  const db = createAdminClient();
  return {
    async insert(row) {
      const { data, error } = await db.from("email_outbox").insert(row).select("id").single();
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

function supabaseClientDeps(): ClientNotifyDeps {
  const db = createAdminClient();
  return {
    ...supabaseNotifyDeps(),
    personalLine: emailPersonalLine,
    async clientEmail(brandId) {
      const { data: brand, error } = await db.from("brands").select("owner_id, contact_email").eq("id", brandId).maybeSingle();
      if (error || !brand) return null;
      const { data: owner } = await db.from("profiles").select("email").eq("id", brand.owner_id as string).maybeSingle();
      return clientEmailFor(
        { contactEmail: (brand.contact_email as string | null) ?? null, ownerEmail: (owner?.email as string | undefined) ?? null },
        parseAdminEmails(process.env.ADMIN_EMAILS),
      );
    },
  };
}

/** A video passed every check and is now on the client's Video Review page. Never throws. */
export async function notifyVideoReady(brandId: string): Promise<boolean> {
  return notifyClient({
    brandId,
    subject: "A new video is ready for you",
    lines: ["Your new video passed all our quality checks.", "Watch it, then approve it or ask for a redo."],
    path: "/dashboard/review",
  });
}
