import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  BACKGROUND_PHOTO_MAX_BYTES,
  BACKGROUND_PHOTO_PATH,
  BACKGROUND_PHOTO_TYPES,
  BAD_BACKGROUND,
  backgroundFromForm,
  type PhotoLinkResult,
  type StudioBackground,
} from "@/lib/studio-background";

// The photo a client or the team uploads as the Studio Pop background (owner, 16 Dec 2026). It
// goes straight from the browser to the PRIVATE videos bucket through a signed upload link (never
// through our server), under backgrounds/<brand id or "uploads">/<random>.<ext>. Only the worker
// reads it (to draw the video) and the pickers show it through a short signed link.

const bucket = () => createAdminClient().storage.from("videos");

export const BACKGROUND_PHOTO_ERRORS = {
  type: "Use a JPG, PNG or WebP photo.",
  size: "This photo is over 10 MB. Use a smaller one.",
  link: "The photo could not be sent. Please try again.",
  missing: "The photo did not arrive. Upload it again, then save.",
} as const;

/** A link the browser can PUT the photo to. `folder` = the brand id (or "uploads" for Upload & Edit). */
export async function backgroundPhotoUploadLink(folder: string, contentType: string, size: number): Promise<PhotoLinkResult> {
  const ext = BACKGROUND_PHOTO_TYPES[contentType];
  if (!ext) return { ok: false, message: BACKGROUND_PHOTO_ERRORS.type };
  if (!Number.isFinite(size) || size <= 0 || size > BACKGROUND_PHOTO_MAX_BYTES) return { ok: false, message: BACKGROUND_PHOTO_ERRORS.size };
  const path = `backgrounds/${folder}/${randomUUID()}.${ext}`;
  if (!BACKGROUND_PHOTO_PATH.test(path)) return { ok: false, message: BACKGROUND_PHOTO_ERRORS.link };
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[background-photo] upload link failed:", error?.message);
    return { ok: false, message: BACKGROUND_PHOTO_ERRORS.link };
  }
  return { ok: true, path, url: data.signedUrl };
}

/** True when the photo is really in storage (checked before a background with it is saved). */
export async function backgroundPhotoExists(path: string): Promise<boolean> {
  if (!BACKGROUND_PHOTO_PATH.test(path)) return false;
  const folder = path.slice(0, path.lastIndexOf("/"));
  const name = path.slice(path.lastIndexOf("/") + 1);
  const { data, error } = await bucket().list(folder, { search: name, limit: 5 });
  if (error) {
    console.error("[background-photo] check failed:", error.message);
    return false;
  }
  return (data ?? []).some((f) => f.name === name);
}

/** A 1-hour link to show the saved photo in a picker, or null. */
export async function backgroundPhotoPreview(path: string | null | undefined): Promise<string | null> {
  if (!path || !BACKGROUND_PHOTO_PATH.test(path)) return null;
  const { data, error } = await bucket().createSignedUrl(path, 3600);
  return error || !data ? null : data.signedUrl;
}

/**
 * The `background` field of a save form. `given` false = the form had no background box (another
 * template, or before the database update): the saved background is left as it is. A photo must
 * be in `folder` (the brand's own) and really uploaded.
 */
export async function backgroundFromSave(
  formData: FormData,
  folder: string,
): Promise<{ given: false } | { given: true; value: StudioBackground | null } | { error: string }> {
  if (!formData.has("background")) return { given: false };
  const value = backgroundFromForm(formData.get("background"), folder);
  if (value === "bad") return { error: BAD_BACKGROUND };
  if (value?.kind === "photo" && !(await backgroundPhotoExists(value.photo!))) return { error: BACKGROUND_PHOTO_ERRORS.missing };
  return { given: true, value };
}
