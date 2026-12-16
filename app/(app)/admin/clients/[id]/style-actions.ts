"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/plain-error";
import { STYLE_KIT_NAMES, STYLE_KITS } from "@/lib/style-kits";
import { BAD_COLOUR, colourFromForm, TEMPLATE_IDS, VIDEO_TEMPLATES } from "@/lib/templates";
import { createAdminClient } from "@/lib/supabase/admin";
import { backgroundFromSave, backgroundPhotoUploadLink } from "@/lib/background-photo";
import { BACKGROUND_ABOUT, type PhotoLinkResult } from "@/lib/studio-background";

/** Admin → client → Video template → Studio Pop → "Your photo": an upload link into that brand's folder. */
export async function backgroundPhotoLinkAction(brandId: string, input: { type: string; size: number }): Promise<PhotoLinkResult> {
  await requireAdmin();
  if (!z.string().uuid().safeParse(brandId).success) return { ok: false, message: "Client not found." };
  return backgroundPhotoUploadLink(brandId, String(input?.type ?? ""), Number(input?.size));
}

const input = z.object({
  brandId: z.string().uuid(),
  // "auto" = follow the niche (style_kit null).
  kit: z.enum(["auto", ...STYLE_KIT_NAMES]),
});

// Admin → client → "Video style". New edits use the saved kit; videos already made keep their look.
export async function saveStyleKitAction(brandId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = input.safeParse({ brandId, kit: formData.get("kit") });
  if (!parsed.success) return { status: "error", message: "Pick a style from the list." };
  const styleKit = parsed.data.kit === "auto" ? null : parsed.data.kit;
  const { error } = await createAdminClient().from("brands").update({ style_kit: styleKit }).eq("id", parsed.data.brandId);
  if (error) {
    logAdminError("[style-kit] save failed", { brandId: parsed.data.brandId }, error);
    return { status: "error", message: "Could not save the style. Try again." };
  }
  revalidatePath(`/admin/clients/${parsed.data.brandId}`);
  return { status: "ok", message: styleKit ? `Saved: ${STYLE_KITS[styleKit].label}. New videos use it.` : "Saved: follows the niche." };
}

const templateInput = z.object({
  brandId: z.string().uuid(),
  // "none" = the old style (no template, no the B-roll pick step).
  template: z.enum(["none", ...TEMPLATE_IDS]),
});

// Admin → client → "Video template". New videos are made on it (the B-roll pick first).
export async function saveVideoTemplateAction(brandId: string, _previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = templateInput.safeParse({ brandId, template: formData.get("template") });
  if (!parsed.success) return { status: "error", message: "Pick a template." };
  const template = parsed.data.template === "none" ? null : parsed.data.template;
  // The colour (owner, 11 Dec 2026): absent from the form = left as it is (the box is hidden before its migration).
  const colourGiven = formData.has("colour");
  const colour = colourFromForm(formData.get("colour"));
  if (colour === "bad") return { status: "error", message: BAD_COLOUR };
  const background = await backgroundFromSave(formData, parsed.data.brandId);
  if ("error" in background) return { status: "error", message: background.error };
  const { error } = await createAdminClient()
    .from("brands")
    .update({
      video_template: template,
      ...(colourGiven ? { video_colour: colour } : {}),
      ...(background.given ? { video_background: background.value } : {}),
    })
    .eq("id", parsed.data.brandId);
  if (error) {
    logAdminError("[video-template] save failed", { brandId: parsed.data.brandId }, error);
    const missing = error.code === "42703" || /video_template|video_colour|video_background/.test(error.message);
    return {
      status: "error",
      message: missing
        ? "The database update for templates, colours or backgrounds has not been run yet (migrations 20261207010000, 20261211010000, 20261216020000)."
        : "Could not save the template. Try again.",
    };
  }
  revalidatePath(`/admin/clients/${parsed.data.brandId}`);
  const colourNote =
    (colourGiven && template ? (colour ? ` in ${colour}` : " in its own colours") : "") +
    (background.given ? `, background: ${background.value ? BACKGROUND_ABOUT[background.value.kind].name : "the template's own"}` : "");
  return { status: "ok", message: template ? `Saved: ${VIDEO_TEMPLATES[template].name}${colourNote}. New videos use it.` : "Saved: old style, no template." };
}
