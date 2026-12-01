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
import { z } from "zod";
import { notifyClient } from "@/lib/admin-notify";
import { resolveBrandOwnerId } from "@/lib/brand-owner";
import { inviteClientWithSupabase } from "@/lib/client-invite-store";
import { PlainError, type ActionState } from "@/lib/plain-error";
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

const quickClientSchema = z.object({
  name: z.string().trim().min(1, "Enter the client's name.").max(80, "The name is too long (80 characters at most)."),
  email: z.email("Enter the client's email address.").max(254),
});

/**
 * Admin → New client → "Send the form to the client": saves the client with just a name, marks
 * that the client fills in the brand form themselves, and invites them (the invite link opens
 * their dashboard at the brand form). Invite rules: lib/client-invite.ts.
 */
export async function createClientAndSendForm(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = quickClientSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the name and email." };

  let brandId: string;
  const db = createAdminClient();
  try {
    const ownerId = await resolveBrandOwnerId(admin.id, async (emails) => {
      const { data, error } = await db.from("profiles").select("id").in("email", emails).order("created_at").limit(1).maybeSingle();
      if (error) throw error;
      return (data?.id as string | undefined) ?? null;
    });
    const { data, error } = await db
      .from("brands")
      .insert({ owner_id: ownerId, is_managed: true, name: parsed.data.name, client_form_requested_at: new Date().toISOString() })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "no row returned");
    brandId = data.id as string;
  } catch (error) {
    if (!(error instanceof PlainError)) console.error("[admin] could not save quick client:", error instanceof Error ? error.message : error);
    return { status: "error", message: error instanceof PlainError ? error.message : "Couldn't save the client. Check that Supabase is set up, then try again." };
  }

  try {
    const result = await inviteClientWithSupabase(brandId, parsed.data.email, "/dashboard/brand");
    // Someone who already had a login gets no invite email: tell them about the form instead.
    if (result.status !== "invited") {
      await notifyClient({
        brandId,
        subject: "Please tell us about your brand",
        lines: ["Your content team has set up your dashboard.", "Step 1: answer a few questions about your brand (about 10 minutes)."],
        path: "/dashboard/brand",
      });
    }
  } catch (error) {
    revalidatePath("/admin/clients");
    const why = error instanceof PlainError ? error.message : "the invite email could not be sent";
    if (!(error instanceof PlainError)) console.error("[admin] quick client invite failed:", error instanceof Error ? error.message : error);
    return { status: "error", message: `The client was saved, but ${why} Open the client from Clients and use Invite client to try again.` };
  }

  revalidatePath("/admin/clients");
  redirect(`/admin/clients/${brandId}?invited=1`);
}
