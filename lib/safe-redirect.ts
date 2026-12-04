// After login we send people back to the page they wanted. Only allow paths
// inside this app, so a login link can never bounce someone to another site.

export const DEFAULT_AFTER_LOGIN = "/admin";

export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_AFTER_LOGIN;
  const path = value.trim();
  if (!path.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (path.startsWith("//") || path.startsWith("/\\")) return DEFAULT_AFTER_LOGIN;
  if (path.includes("://")) return DEFAULT_AFTER_LOGIN;
  // Tabs, new lines and other control characters are dropped by the URL parser, so
  // "/<tab>/evil.com" would turn into "//evil.com" (another site). Refuse them, and any
  // backslash, then check that the path really stays on this site.
  if (/[\u0000-\u001f\u007f\\]/.test(path)) return DEFAULT_AFTER_LOGIN;
  const base = "https://this-app.invalid";
  try {
    if (new URL(path, base).origin !== base) return DEFAULT_AFTER_LOGIN;
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
  if (path === "/login" || path.startsWith("/login?") || path.startsWith("/auth/")) {
    return DEFAULT_AFTER_LOGIN;
  }
  return path;
}

/**
 * Where to send someone right after login. Admins go where they asked
 * (default /admin). A client (not an admin) asking for an /admin page would
 * only get "Not found", so they go to their own dashboard instead.
 */
export function afterLoginPath(next: unknown, isAdmin: boolean): string {
  const path = safeNextPath(next);
  if (!isAdmin && isAdminPath(path.split("?")[0])) return "/dashboard";
  return path;
}

export function isProtectedPath(path: string): boolean {
  return isUnder(path, "/dashboard") || isUnder(path, "/admin");
}

export function isAdminPath(path: string): boolean {
  return isUnder(path, "/admin");
}

function isUnder(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}
