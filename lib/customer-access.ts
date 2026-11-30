import { isLocalAuthBypassEnabled } from "@/lib/config";

// Pure rules for who sees the client portal how (no cookies, no database),
// so they are unit tested in tests/unit/customer-access.test.ts.

export function isPreviewBrandId(value: string | null | undefined): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
}

/**
 * Where an admin opening /dashboard should go instead, or null when the
 * portal may render. Without a chosen client (preview cookie) an admin is
 * sent back to Admin → Clients to pick one. The laptop-only auth bypass keeps
 * the old behaviour (first client, read-only) for local testing.
 */
export function adminPortalRedirect(
  user: { isAdmin: boolean },
  previewCookie: string | null,
  bypass: boolean = isLocalAuthBypassEnabled(),
): string | null {
  if (!user.isAdmin || bypass || isPreviewBrandId(previewCookie)) return null;
  return "/admin/clients";
}

/** Admins (and the laptop bypass) only ever get the read-only preview; clients never do. */
export function isReadOnlyPortal(user: { isAdmin: boolean }): boolean {
  return user.isAdmin;
}
