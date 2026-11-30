import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { isReadOnlyPortal } from "@/lib/customer-access";

export { adminPortalRedirect, isPreviewBrandId } from "@/lib/customer-access";

export const CUSTOMER_PREVIEW_COOKIE = "creator-tool-preview-brand";

export async function previewBrandId(): Promise<string | null> {
  return (await cookies()).get(CUSTOMER_PREVIEW_COOKIE)?.value ?? null;
}

/**
 * True for every admin. An admin only ever sees the client portal as a
 * read-only preview, so a team member can never approve a script, send
 * feedback or start a consent "as the client" by mistake.
 */
export async function isClientPreview(): Promise<boolean> {
  const user = await getCurrentUser();
  return Boolean(user && isReadOnlyPortal(user));
}
