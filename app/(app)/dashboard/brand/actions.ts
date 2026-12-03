"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notifyAdmins } from "@/lib/admin-notify";
import { requireUser } from "@/lib/auth";
import { saveBrandVersion } from "@/lib/brand-versions";
import { brandFieldErrors, brandInputFromFormData, brandInputSchema, brandInputToRow, type BrandFormState } from "@/lib/brand-input";
import { getBrand } from "@/lib/brands";
import { runClaudeTask } from "@/lib/claude";
import { isClientPreview } from "@/lib/customer-preview";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Client → Your brand → "Send to the team". Saves the client's brand answers on their own brand
 * (only theirs, only before they approved a profile), drafts the brand profile with the AI
 * (one call; if it fails the team presses Write profile), and emails the team.
 * The answers are written with the secret key AFTER the ownership check (customers never write
 * tables directly). Autopilot is the team's setting: the client form never changes it.
 */
export async function submitClientBrandAction(prev: BrandFormState, formData: FormData): Promise<BrandFormState> {
  const user = await requireUser("/dashboard/brand");
  const values = brandInputFromFormData(formData);
  const attempt = (prev.attempt ?? 0) + 1;
  if (await isClientPreview()) return { status: "error", message: "Preview mode is read-only.", values, attempt };

  const parsed = brandInputSchema.safeParse(values);
  if (!parsed.success) {
    return { status: "error", message: "Please fix the answers marked below.", fieldErrors: brandFieldErrors(parsed.error), values, attempt };
  }

  const db = createAdminClient();
  const { data: brand, error } = await db
    .from("brands")
    .select("id, name, profile_approved_at, client_form_submitted_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !brand) return { status: "error", message: "Your workspace is not ready yet. Please contact the team.", values, attempt };
  if (brand.profile_approved_at) {
    return { status: "error", message: "Your profile is already approved. To change something, use “Ask for a change” on this page.", values, attempt };
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { owner_id, is_managed, autopilot_level, ...answers } = brandInputToRow(parsed.data, { ownerId: user.id, isManaged: true });
  const saved = await db
    .from("brands")
    .update({ ...answers, client_form_submitted_at: new Date().toISOString(), profile_sent_at: null })
    .eq("id", brand.id)
    .eq("owner_id", user.id);
  if (saved.error) {
    console.error("[dashboard] brand form not saved:", saved.error.message);
    return { status: "error", message: "We couldn't save your answers. Please try again in a minute.", values, attempt };
  }

  // A first profile draft for the team (they check it before the client sees it).
  let drafted = false;
  try {
    const full = await getBrand(brand.id);
    if (full) {
      const profile = await runClaudeTask("brand_profile", { brand: full, input: {} });
      await saveBrandVersion(db, brand.id, profile, "generated");
      drafted = true;
    }
  } catch (draftError) {
    console.error("[dashboard] profile draft failed:", draftError instanceof Error ? draftError.message : draftError);
  }

  await notifyAdmins({
    brandId: brand.id,
    kind: "admin_notice",
    subject: `${brand.client_form_submitted_at ? "Brand form updated" : "Brand form received"}: ${parsed.data.name}`,
    lines: [
      `${parsed.data.name} ${brand.client_form_submitted_at ? "changed their brand form answers" : "filled in their brand form"}.`,
      drafted ? "A brand profile draft is ready." : "The profile draft could not be written: press Write profile.",
      "",
      "Next: check the profile, edit it if needed, then press Send profile to client.",
    ],
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/brand");
  // The page shows a pop-up from this: "first" = sent for the first time, "updated" = answers changed.
  redirect(`/dashboard/brand?sent=${brand.client_form_submitted_at ? "updated" : "first"}`);
}
