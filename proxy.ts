import { NextResponse, type NextRequest } from "next/server";
import { updateSession, withSessionCookies } from "@/lib/supabase/proxy";
import { isAdminEmail } from "@/lib/admin";
import { isLocalAuthBypassEnabled } from "@/lib/config";
import { isAdminPath, isProtectedPath } from "@/lib/safe-redirect";

/** Preserve old Supabase emails that still point at the former home page. */
export function legacyAuthCallbackUrl(request: NextRequest): URL | null {
  if (request.nextUrl.pathname !== "/") return null;
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  if (!code && !tokenHash) return null;

  const callback = request.nextUrl.clone();
  callback.pathname = "/auth/callback";
  callback.search = "";
  if (code) callback.searchParams.set("code", code);
  if (tokenHash) callback.searchParams.set("token_hash", tokenHash);
  const type = request.nextUrl.searchParams.get("type");
  if (type) callback.searchParams.set("type", type);
  callback.searchParams.set("next", "/admin");
  return callback;
}

// Runs before every page request (Next.js 16 calls middleware "proxy").
// 1. Keeps login sessions fresh.
// 2. Quick check: logged-out people can't open /dashboard or /admin,
//    and non-admins can't open /admin.
// The real permission checks also run on the server in each page and action.
export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;
  const localBypass = isLocalAuthBypassEnabled();

  const legacyAuthUrl = legacyAuthCallbackUrl(request);
  if (legacyAuthUrl) return withSessionCookies(response, NextResponse.redirect(legacyAuthUrl));

  // The local bypass skips authentication for previewing both workspaces.
  // Do not redirect /dashboard to /admin: that made the customer dashboard
  // impossible to preview while the emergency bypass was enabled.
  if (localBypass && path === "/login") {
    return withSessionCookies(response, NextResponse.redirect(new URL("/admin", request.url)));
  }

  if (isProtectedPath(path) && !user && !localBypass) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", path);
    return withSessionCookies(response, NextResponse.redirect(loginUrl));
  }

  if (isAdminPath(path) && !localBypass && user && !isAdminEmail(user.email)) {
    return withSessionCookies(response, new NextResponse("Not found", { status: 404 }));
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static files and images.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|txt)$).*)",
  ],
};
