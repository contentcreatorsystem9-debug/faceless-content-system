"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/config";
import { CUSTOMER_PREVIEW_COOKIE } from "@/lib/customer-preview";

/** Logs out (admin or client) and clears any admin "preview as client" cookie. */
export async function signOut() {
  if (getSupabasePublicConfig()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  (await cookies()).delete(CUSTOMER_PREVIEW_COOKIE);
  redirect("/login");
}
