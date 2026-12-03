"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl, getSupabasePublicConfig, isGoogleLoginEnabled, isMockEmail } from "@/lib/config";
import { emailLoginLink } from "@/lib/auth-links";
import { resendReady } from "@/lib/resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminEmail } from "@/lib/admin";
import { isNoAccountError } from "@/lib/login-errors";
import { safeNextPath } from "@/lib/safe-redirect";

export type LoginState =
  | { status: "idle"; message: string }
  | { status: "sent"; message: string; email: string }
  | { status: "error"; message: string };

const emailSchema = z.email();

function callbackUrl(next: string) {
  return `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;
}

const SENT_MESSAGE = "If this email has an account, a login link is on its way. Check your inbox.";

/**
 * Emails a one-time login link. Only people who already have an account (an
 * invited client, or an admin) get one. A new account is created here only
 * for an email listed in ADMIN_EMAILS; clients get theirs from the admin's
 * invite. Unknown emails see the same message as everyone else, so the page
 * never reveals which emails have accounts.
 */
export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) {
    return { status: "error", message: "Please enter a valid email address." };
  }
  if (!getSupabasePublicConfig()) {
    return { status: "error", message: "Login isn't set up yet. The Supabase keys are missing." };
  }

  const next = safeNextPath(formData.get("next"));

  // Our own email (Resend) when it really sends: no Supabase mail limits, and EMAIL_TEST_TO works.
  if (resendReady(isMockEmail())) {
    try {
      const { data, error: lookupError } = await createAdminClient().from("profiles").select("id").eq("email", parsed.data).limit(1).maybeSingle();
      if (lookupError) throw lookupError;
      await emailLoginLink(parsed.data, next, { hasAccount: Boolean(data), isAdmin: isAdminEmail(parsed.data) });
      // Unknown emails see the same message (no email is sent to them).
      return { status: "sent", message: SENT_MESSAGE, email: parsed.data };
    } catch (error) {
      console.error("[login] login email failed:", error instanceof Error ? error.message : error);
      return { status: "error", message: "We couldn't send the login email. Please try again in a minute." };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: callbackUrl(next), shouldCreateUser: isAdminEmail(parsed.data) },
  });

  if (error && isNoAccountError(error)) {
    return { status: "sent", message: SENT_MESSAGE, email: parsed.data };
  }

  if (error) {
    console.error("[login] magic link failed:", error.status, error.code, error.message);
    const tooMany = error.status === 429;
    return {
      status: "error",
      message: tooMany
        ? "Too many login emails just now. Please wait a minute and try again."
        : "We couldn't send the login email. Please try again in a minute.",
    };
  }

  return { status: "sent", message: SENT_MESSAGE, email: parsed.data };
}

/** Starts Google login (only when NEXT_PUBLIC_GOOGLE_LOGIN=true). */
export async function signInWithGoogle(formData: FormData) {
  if (!isGoogleLoginEnabled() || !getSupabasePublicConfig()) redirect("/login");

  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(next) },
  });

  if (error || !data.url) {
    console.error("[login] google failed:", error?.message);
    redirect("/login?error=google");
  }
  redirect(data.url);
}
