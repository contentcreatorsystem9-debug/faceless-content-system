"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/lib/plain-error";
import { STYLE_KIT_NAMES, STYLE_KITS } from "@/lib/style-kits";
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
