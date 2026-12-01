import { z } from "zod";
import { renderEmailHtml } from "@/lib/email-template";

// The public landing site's two forms (frontend/): waitlist and contact. Pure logic with its
// dependencies passed in, so it is tested without a database or email. The routes are
// app/api/public/waitlist and app/api/public/contact; the real dependencies are in
// lib/public-forms-deps.ts.

const email = z.string().trim().toLowerCase().email().max(254);

export const waitlistInput = z.object({
  email,
  /** Spam trap: a hidden field real people never fill. */
  website: z.string().max(200).optional(),
  page: z.string().max(200).optional(),
});

export const contactInput = z.object({
  name: z.string().trim().min(1).max(120),
  email,
  message: z.string().trim().min(1).max(5000),
  website: z.string().max(200).optional(),
  page: z.string().max(200).optional(),
});

/** Most sign-ups or messages accepted in any 10 minutes (a flood guard, not a per-person limit). */
export const FLOOD = { window_min: 10, waitlist_max: 40, contact_max: 20 };

export type FormOutcome = { status: number; body: { ok: boolean; message?: string } };
export type OutgoingMail = { to: string; subject: string; body: string; html: string };

export type PublicFormDeps = {
  /** "duplicate" when the email is already on the list. */
  insertWaitlist(row: { email: string; source: string | null }): Promise<"created" | "duplicate">;
  insertContact(row: { name: string; email: string; message: string; source: string | null }): Promise<void>;
  recentCount(table: "waitlist_signups" | "contact_messages", sinceIso: string): Promise<number>;
  /** Sends one email. A failure is only logged by the caller. */
  sendMail(mail: OutgoingMail): Promise<void>;
  adminEmails: string[];
  now?: () => Date;
};

const OK: FormOutcome = { status: 200, body: { ok: true } };
const BAD_EMAIL: FormOutcome = { status: 400, body: { ok: false, message: "Please enter a valid email address." } };
const BUSY: FormOutcome = { status: 429, body: { ok: false, message: "We are getting a lot of messages right now. Please try again in a few minutes." } };
const FAILED: FormOutcome = { status: 500, body: { ok: false, message: "We couldn't save that just now. Please try again in a minute." } };

const source = (page: string | undefined) => (page && page.startsWith("/") ? page.slice(0, 200) : null);

async function trySend(deps: PublicFormDeps, mail: OutgoingMail) {
  try {
    await deps.sendMail(mail);
  } catch (error) {
    console.error("[public-forms] email not sent:", error instanceof Error ? error.message : error);
  }
}

function sinceIso(deps: PublicFormDeps): string {
  return new Date((deps.now?.() ?? new Date()).getTime() - FLOOD.window_min * 60_000).toISOString();
}

export async function handleWaitlist(raw: unknown, deps: PublicFormDeps): Promise<FormOutcome> {
  const parsed = waitlistInput.safeParse(raw);
  if (!parsed.success) return BAD_EMAIL;
  if (parsed.data.website) return OK; // a robot filled the trap: say yes, save nothing
  try {
    if ((await deps.recentCount("waitlist_signups", sinceIso(deps))) >= FLOOD.waitlist_max) return BUSY;
    const where = source(parsed.data.page);
    const result = await deps.insertWaitlist({ email: parsed.data.email, source: where });
    if (result === "created") {
      await trySend(deps, {
        to: parsed.data.email,
        subject: "You're on the Twinly waitlist",
        body: [
          "Hi,",
          "",
          "Thanks for joining the Twinly waitlist.",
          "We will email you once, the day we open. Prices are announced before you pay anything.",
          "",
          "If this was not you, you can ignore this email.",
          "",
          "— The Twinly team",
        ].join("\n"),
        html: renderEmailHtml({
          heading: "You're on the list",
          lines: ["Thanks for joining the Twinly waitlist.", "We will email you once, the day we open. Prices are announced before you pay anything.", "If this was not you, you can ignore this email."],
          from: "Twinly",
          preheader: "We will email you the day we open.",
        }),
      });
      for (const to of deps.adminEmails) {
        await trySend(deps, {
          to,
          subject: "New waitlist signup",
          body: `${parsed.data.email} joined the waitlist${where ? ` (from ${where})` : ""}.`,
          html: renderEmailHtml({ heading: "New waitlist signup", lines: [parsed.data.email, where ? `From the page ${where}` : ""], from: "Creator Tool · team" }),
        });
      }
    }
    // A repeat sign-up looks the same to the visitor (nobody learns who is on the list).
    return OK;
  } catch (error) {
    console.error("[public-forms] waitlist failed:", error instanceof Error ? error.message : error);
    return FAILED;
  }
}

export async function handleContact(raw: unknown, deps: PublicFormDeps): Promise<FormOutcome> {
  const parsed = contactInput.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { status: 400, body: { ok: false, message: field === "email" ? "Please enter a valid email address." : "Please fill in your name and a message." } };
  }
  if (parsed.data.website) return OK;
  try {
    if ((await deps.recentCount("contact_messages", sinceIso(deps))) >= FLOOD.contact_max) return BUSY;
    const where = source(parsed.data.page);
    await deps.insertContact({ name: parsed.data.name, email: parsed.data.email, message: parsed.data.message, source: where });
    for (const to of deps.adminEmails) {
      await trySend(deps, {
        to,
        subject: `Website message from ${parsed.data.name}`,
        body: [`From: ${parsed.data.name} <${parsed.data.email}>`, "", parsed.data.message].join("\n"),
        html: renderEmailHtml({
          heading: `Message from ${parsed.data.name}`,
          lines: [`Reply to: ${parsed.data.email}`],
          quote: { label: "Message", text: parsed.data.message },
          from: "Creator Tool · team",
        }),
      });
    }
    return OK;
  } catch (error) {
    console.error("[public-forms] contact failed:", error instanceof Error ? error.message : error);
    return FAILED;
  }
}

/** Which website may call the API from a browser: LANDING_ORIGINS (comma list), plus localhost:3100 outside production. */
export function allowedOrigins(env: { LANDING_ORIGINS?: string; NODE_ENV?: string }): string[] {
  const list = (env.LANDING_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (env.NODE_ENV !== "production") list.push("http://localhost:3100");
  return list;
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const base = { Vary: "Origin" };
  if (!origin || !allowed.includes(origin)) return base;
  return {
    ...base,
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}
