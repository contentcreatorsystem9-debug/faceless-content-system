"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/plain-error";
import { STYLE_KIT_NAMES, STYLE_KITS } from "@/lib/style-kits";
import { TEMPLATE_IDS, VIDEO_TEMPLATES } from "@/lib/templates";
import { createAdminClient } from "@/lib/supabase/admin";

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
  const { error } = await createAdminClient().from("brands").update({ video_template: template }).eq("id", parsed.data.brandId);
  if (error) {
    logAdminError("[video-template] save failed", { brandId: parsed.data.brandId }, error);
    const missing = error.code === "42703" || /video_template/.test(error.message);
    return { status: "error", message: missing ? "The database update for templates has not been run yet (migration 20261207010000)." : "Could not save the template. Try again." };
  }
  revalidatePath(`/admin/clients/${parsed.data.brandId}`);
  return { status: "ok", message: template ? `Saved: ${VIDEO_TEMPLATES[template].name}. New videos use it.` : "Saved: old style, no template." };
}
