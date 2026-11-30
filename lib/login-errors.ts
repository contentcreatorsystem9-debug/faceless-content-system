// Supabase Auth error helpers for the login and invite actions.

/** Supabase answers like this when an email has no account and we did not allow a new one. */
export function isNoAccountError(error: { code?: string | null; message?: string | null }): boolean {
  if (error.code && ["otp_disabled", "signup_disabled", "user_not_found"].includes(error.code)) return true;
  return /signups? not allowed/i.test(error.message ?? "");
}

/** Supabase answers like this when an invite goes to an email that already has an account. */
export function isExistingUserError(error: { code?: string | null; message?: string | null }): boolean {
  if (error.code && ["email_exists", "user_already_exists"].includes(error.code)) return true;
  return /already (been )?registered|already exists/i.test(error.message ?? "");
}
