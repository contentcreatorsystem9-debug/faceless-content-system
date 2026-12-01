import "server-only";
import { readEnv } from "@/lib/config";
import { testBannerHtml } from "@/lib/email-template";
import { PlainError } from "@/lib/plain-error";

/** `body` is the plain text version (always sent); `html` the designed one (lib/email-template.ts). */
export type OutgoingEmail = { to: string; subject: string; body: string; html?: string };

/**
 * Test switch: EMAIL_TEST_TO=<one inbox>. Every email (to clients, admins, invites, login links)
 * goes to that inbox instead, and its subject says who it was meant for. Used while the sending
 * domain is not verified in Resend (Resend then only delivers to the account's own email).
 * Empty = real recipients.
 */
export function emailTestInbox(): string | null {
  const to = readEnv("EMAIL_TEST_TO")?.trim().toLowerCase();
  return to && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? to : null;
}

/** Where the email really goes, and how it looks, with the test switch applied. Pure. */
export function routeEmail(email: OutgoingEmail, testInbox: string | null): OutgoingEmail {
  if (!testInbox || email.to.trim().toLowerCase() === testInbox) return email;
  return {
    to: testInbox,
    subject: `[TEST → ${email.to}] ${email.subject}`,
    body: `(Test mode: this email was meant for ${email.to}.)\n\n${email.body}`,
    ...(email.html ? { html: testBannerHtml(email.html, email.to) } : {}),
  };
}

/** Sends an email through Resend (designed HTML when given, always with the plain text). Never expose the API key in errors. */
export async function sendResendEmail(input: OutgoingEmail): Promise<void> {
  const apiKey = readEnv("RESEND_API_KEY");
  const from = readEnv("EMAIL_FROM");
  if (!apiKey || !from) throw new PlainError("Email delivery is not set up. Add RESEND_API_KEY and EMAIL_FROM.");
  const email = routeEmail(input, emailTestInbox());
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email.to], subject: email.subject, text: email.body, ...(email.html ? { html: email.html } : {}) }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new PlainError("Email delivery could not be reached. Try again.", { cause: error });
  }
  if (!response.ok) {
    console.error(`[email] Resend returned HTTP ${response.status}`);
    throw new PlainError(`Email delivery failed (${response.status}). Check the Resend domain/from address.`);
  }
}

/** True when emails really go out through Resend (key + sender set, MOCK_EMAIL off). */
export function resendReady(mockEmail: boolean): boolean {
  return !mockEmail && Boolean(readEnv("RESEND_API_KEY") && readEnv("EMAIL_FROM"));
}
