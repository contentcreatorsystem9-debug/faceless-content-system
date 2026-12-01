import "server-only";
import { getSiteUrl } from "@/lib/config";
import { renderEmailHtml } from "@/lib/email-template";
import { sendResendEmail } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";

// Login and invite links sent through OUR email (Resend) instead of Supabase's built-in mailer
// (which only reaches the project's team and allows a few emails an hour). Supabase still makes
// the one-time token (auth.admin.generateLink); we email a link to /auth/callback, which checks
// it with verifyOtp (token_hash + type). The link is a secret: it is never saved or logged.
// Used only when Resend really sends (lib/resend.ts resendReady); otherwise the old Supabase emails.

export type LinkType = "magiclink" | "invite";

export function authLinkUrl(site: string, tokenHash: string, type: LinkType, next: string): string {
  const url = new URL("/auth/callback", site);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  url.searchParams.set("next", next);
  return url.toString();
}

type LinkEmail = { subject: string; body: string; html: string };

export function loginEmail(link: string): LinkEmail {
  return {
    subject: "Your login link",
    html: renderEmailHtml({
      heading: "Your login link",
      lines: ["Press the button to log in to your content dashboard."],
      button: { label: "Log in", url: link },
      smallPrint: "The link works once and expires in about an hour. If you did not ask for it, you can ignore this email.",
      preheader: "Your one-time login link",
    }),
    body: ["Hi,", "", "Open this link to log in (it works once and expires in about an hour):", link, "", "If you did not ask for it, you can ignore this email."].join("\n"),
  };
}

export function inviteEmail(link: string): LinkEmail {
  return {
    subject: "You're invited to your content dashboard",
    html: renderEmailHtml({
      heading: "Your content dashboard is ready",
      lines: [
        "Your content team has set up your own dashboard. Here you fill in your brand form, approve your content plan and scripts, and watch your videos.",
        "Press the button to sign in for the first time.",
      ],
      button: { label: "Open my dashboard", url: link },
      smallPrint: "The link works once. Next time, log in with your email on the login page.",
      preheader: "Your content team has set up your dashboard",
    }),
    body: [
      "Hi,",
      "",
      "Your content team has set up your dashboard. Open this link to sign in (it works once):",
      link,
      "",
      "Next time, log in with your email at the login page.",
    ].join("\n"),
  };
}

export type AuthLinkDeps = {
  generate(type: LinkType, email: string): Promise<{ tokenHash: string; userId: string }>;
  createConfirmedUser(email: string): Promise<void>;
  send(input: { to: string; subject: string; body: string; html?: string }): Promise<void>;
  site?: string;
};

function supabaseDeps(): AuthLinkDeps {
  const db = createAdminClient();
  return {
    async generate(type, email) {
      const { data, error } = await db.auth.admin.generateLink({ type, email });
      if (error) throw error;
      const tokenHash = data.properties?.hashed_token;
      if (!tokenHash || !data.user) throw new Error("No link returned.");
      return { tokenHash, userId: data.user.id };
    },
    async createConfirmedUser(email) {
      const { error } = await db.auth.admin.createUser({ email, email_confirm: true });
      if (error) throw error;
    },
    send: sendResendEmail,
  };
}

/** Invites a NEW client: creates the login, emails the invite link. Returns the new user id. */
export async function emailInvite(email: string, next: string, deps: AuthLinkDeps = supabaseDeps()): Promise<string> {
  const { tokenHash, userId } = await deps.generate("invite", email);
  await deps.send({ to: email, ...inviteEmail(authLinkUrl(deps.site ?? getSiteUrl(), tokenHash, "invite", next)) });
  return userId;
}

/**
 * Emails a login link to someone who has an account. An admin email without an account gets
 * one first (admins are the only people created here; clients come from invites).
 */
export async function emailLoginLink(
  email: string,
  next: string,
  opts: { hasAccount: boolean; isAdmin: boolean },
  deps: AuthLinkDeps = supabaseDeps(),
): Promise<"sent" | "no_account"> {
  if (!opts.hasAccount) {
    if (!opts.isAdmin) return "no_account";
    await deps.createConfirmedUser(email);
  }
  const { tokenHash } = await deps.generate("magiclink", email);
  await deps.send({ to: email, ...loginEmail(authLinkUrl(deps.site ?? getSiteUrl(), tokenHash, "magiclink", next)) });
  return "sent";
}
