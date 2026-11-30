"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import {
  brandFieldErrors,
  brandInputFromFormData,
  brandInputSchema,
  brandInputToRow,
  type BrandFormState,
} from "@/lib/brand-input";
import { resolveBrandOwnerId } from "@/lib/brand-owner";
import { PlainError } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin → Clients → New client. Saves a done-for-you (managed) brand.
 * The admin who adds it is the owner until the client gets their own login (Phase 6).
 */
export async function createManagedBrand(_prev: BrandFormState, formData: FormData): Promise<BrandFormState> {
  const admin = await requireAdmin();

  const values = brandInputFromFormData(formData);
  const attempt = (_prev.attempt ?? 0) + 1;
  const parsed = brandInputSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the answers marked below.",
      fieldErrors: brandFieldErrors(parsed.error),
      values,
      attempt,
    };
  }

  let brandId: string;
  try {
    const db = createAdminClient();
    // With the laptop auth bypass the admin is not a real user: use a real admin profile.
    const ownerId = await resolveBrandOwnerId(admin.id, async (emails) => {
      const { data, error } = await db.from("profiles").select("id").in("email", emails).order("created_at").limit(1).maybeSingle();
      if (error) throw error;
      return (data?.id as string | undefined) ?? null;
    });
    const { data, error } = await db
      .from("brands")
      .insert(brandInputToRow(parsed.data, { ownerId, isManaged: true }))
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "no row returned");
    brandId = data.id as string;
  } catch (error) {
    if (!(error instanceof PlainError)) console.error("[admin] could not save brand:", error instanceof Error ? error.message : error);
    return {
      status: "error",
      message: error instanceof PlainError ? error.message : "Couldn't save the client. Check that Supabase is set up, then try again.",
      values,
      attempt,
    };
  }

  revalidatePath("/admin/clients");
  redirect(`/admin/clients/${brandId}`);
}
