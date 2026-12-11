"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { notifyAdmins } from "@/lib/admin-notify";
import { requireUser } from "@/lib/auth";
import { isClientPreview } from "@/lib/customer-preview";
import type { ActionState } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";
import { BAD_COLOUR, colourFromForm, TEMPLATE_IDS, VIDEO_TEMPLATES } from "@/lib/templates";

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
  const { data: brand, error } = await db
    .from("brands")
    .select("id, name")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !brand) return { status: "error", message: "Your workspace is not ready yet. Please contact the team." };

  const saved = await db
    .from("brands")
    .update(colourGiven ? { video_template: parsed.data, video_colour: colour } : { video_template: parsed.data })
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
      "New videos use it: the AI picks the clips for each one, then the edit runs.",
    ],
  });
  revalidatePath("/dashboard/brand");
  return { status: "ok", message: `Saved: ${name}${colourGiven && colour ? ` in your colour` : ""}. Your next videos use this look.` };
}
