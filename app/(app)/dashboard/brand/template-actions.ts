"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { notifyAdmins } from "@/lib/admin-notify";
import { requireUser } from "@/lib/auth";
import { isClientPreview } from "@/lib/customer-preview";
import type { ActionState } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";
import { backgroundFromSave, backgroundPhotoUploadLink } from "@/lib/background-photo";
import { BACKGROUND_ABOUT, type PhotoLinkResult } from "@/lib/studio-background";
import { BAD_COLOUR, colourFromForm, TEMPLATE_IDS, VIDEO_TEMPLATES } from "@/lib/templates";

const ownBrand = async (userId: string) =>
  createAdminClient().from("brands").select("id, name").eq("owner_id", userId).order("created_at", { ascending: true }).limit(1).maybeSingle();

/** Client → Your video look → Studio Pop → "Your photo": an upload link into the client's OWN brand folder. */
export async function clientBackgroundPhotoLinkAction(input: { type: string; size: number }): Promise<PhotoLinkResult> {
  const user = await requireUser("/dashboard/brand");
  if (await isClientPreview()) return { ok: false, message: "Preview mode is read-only." };
  const { data: brand, error } = await ownBrand(user.id);
  if (error || !brand) return { ok: false, message: "Your workspace is not ready yet. Please contact the team." };
  return backgroundPhotoUploadLink(brand.id, String(input?.type ?? ""), Number(input?.size));
}

/**
 * Client → Your brand → "Your video look" → "Use this look". Saves the look on the client's OWN
 * brand only (owner check in the update itself), written with the secret key after the check
 * (customers never write tables directly). New videos use it; the team is emailed.
 */
export async function saveClientTemplateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser("/dashboard/brand");
  if (await isClientPreview()) return { status: "error", message: "Preview mode is read-only." };
  const parsed = z.enum(TEMPLATE_IDS).safeParse(formData.get("template"));
  if (!parsed.success) return { status: "error", message: "Tap a look first." };
  const colourGiven = formData.has("colour");
  const colour = colourFromForm(formData.get("colour"));
  if (colour === "bad") return { status: "error", message: BAD_COLOUR };

  const db = createAdminClient();
  const { data: brand, error } = await ownBrand(user.id);
  if (error || !brand) return { status: "error", message: "Your workspace is not ready yet. Please contact the team." };
  // Studio Pop's background (owner, 16 Dec 2026): only sent with the Studio Pop look.
  const background = await backgroundFromSave(formData, brand.id);
  if ("error" in background) return { status: "error", message: background.error };

  const saved = await db
    .from("brands")
    .update({
      video_template: parsed.data,
      ...(colourGiven ? { video_colour: colour } : {}),
      ...(background.given ? { video_background: background.value } : {}),
    })
    .eq("id", brand.id)
    .eq("owner_id", user.id);
  if (saved.error) {
    console.error("[dashboard] video look not saved:", saved.error.message);
    return { status: "error", message: "We couldn't save your look. Please try again in a minute." };
  }

  const name = VIDEO_TEMPLATES[parsed.data].name;
  await notifyAdmins({
    brandId: brand.id,
    kind: "admin_notice",
    subject: `Video look chosen: ${brand.name}`,
    lines: [
      `${brand.name} chose the video look “${name}”${colourGiven ? (colour ? ` in the colour ${colour}` : " in its own colours") : ""}.`,
      ...(background.given ? [`Background: ${background.value ? BACKGROUND_ABOUT[background.value.kind].name : "the template's own"}.`] : []),
      "New videos use it: the AI picks the clips for each one, then the edit runs.",
    ],
  });
  revalidatePath("/dashboard/brand");
  return { status: "ok", message: `Saved: ${name}${colourGiven && colour ? ` in your colour` : ""}. Your next videos use this look.` };
}
