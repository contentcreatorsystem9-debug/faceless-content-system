import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export type ClientFeedbackKind = "plan_approved" | "plan_change" | "script_approved" | "script_change" | "profile_change" | "profile_approved" | "video_redo" | "video_changes";

export type ClientFeedbackRow = {
  id: string;
  brand_id: string;
  post_id: string | null;
  script_id: string | null;
  customer_id: string;
  kind: ClientFeedbackKind;
  message: string | null;
  status: "open" | "resolved";
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
};

const COLUMNS = "id, brand_id, post_id, script_id, customer_id, kind, message, status, resolved_at, resolved_by, created_at";

export async function listClientFeedback(brandId: string): Promise<ClientFeedbackRow[]> {
  const { data, error } = await createAdminClient()
    .from("client_feedback")
    .select(COLUMNS)
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Could not load client requests: ${error.message}`);
  return (data ?? []) as ClientFeedbackRow[];
}

/** Audit fix 28: every open request across all clients, newest first (the admin dashboard inbox). */
export async function listOpenClientFeedback(limit = 30): Promise<(ClientFeedbackRow & { brand_name: string | null })[]> {
  const { data, error } = await createAdminClient()
    .from("client_feedback")
    .select(`${COLUMNS}, brands(name)`)
    .eq("status", "open")
    .neq("kind", "plan_approved")
    .neq("kind", "script_approved")
    .neq("kind", "profile_approved")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load client requests: ${error.message}`);
  return ((data ?? []) as (ClientFeedbackRow & { brands: { name: string } | { name: string }[] | null })[]).map(({ brands, ...row }) => ({
    ...row,
    brand_name: (Array.isArray(brands) ? brands[0]?.name : brands?.name) ?? null,
  }));
}

/** Marks one open request done. Returns false when it was not open (already resolved, or unknown). */
export async function resolveClientFeedback(id: string, adminEmail: string): Promise<{ resolved: boolean; brandId: string | null }> {
  const { data, error } = await createAdminClient()
    .from("client_feedback")
    .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: adminEmail })
    .eq("id", id)
    .eq("status", "open")
    .select("brand_id")
    .maybeSingle();
  if (error) throw new Error(`Could not resolve the request: ${error.message}`);
  return { resolved: Boolean(data), brandId: (data?.brand_id as string | undefined) ?? null };
}

/** Approvals are just a record; requests need someone to act on them. */
export function needsAction(kind: ClientFeedbackKind): boolean {
  return kind !== "plan_approved" && kind !== "script_approved" && kind !== "profile_approved";
}

export function feedbackLabel(kind: ClientFeedbackKind): string {
  const labels: Record<ClientFeedbackKind, string> = {
    plan_approved: "Plan approved",
    plan_change: "Plan change requested",
    script_approved: "Script approved",
    script_change: "Script changes requested",
    profile_change: "Profile update requested",
    profile_approved: "Profile approved",
    video_redo: "Video redo requested",
    video_changes: "Video changes requested",
  };
  return labels[kind];
}

/** A request as the Requests tab shows it: with its post title and when the client was emailed. */
export type ClientRequestRow = ClientFeedbackRow & { notified_at: string | null; post_title: string | null };

/**
 * Every request and approval of one client, newest first, for Admin → client → Requests.
 * `notifiedReady` is false while migration 20261201030000 (notified_at) is not pushed yet: the
 * list still loads, and the page asks for the SQL instead of offering Email client.
 */
export async function listClientRequests(brandId: string): Promise<{ rows: ClientRequestRow[]; notifiedReady: boolean }> {
  const db = createAdminClient();
  const query = (columns: string) =>
    db.from("client_feedback").select(`${columns}, posts(title)`).eq("brand_id", brandId).order("created_at", { ascending: false }).limit(100);
  let notifiedReady = true;
  let { data, error } = await query(`${COLUMNS}, notified_at`);
  if (error && /notified_at/.test(error.message)) {
    notifiedReady = false;
    ({ data, error } = await query(COLUMNS));
  }
  if (error) throw new Error(`Could not load client requests: ${error.message}`);
  type Raw = ClientFeedbackRow & { notified_at?: string | null; posts: { title: string } | { title: string }[] | null };
  const rows = ((data ?? []) as unknown as Raw[]).map(({ posts, ...row }) => ({
    ...row,
    notified_at: row.notified_at ?? null,
    post_title: (Array.isArray(posts) ? posts[0]?.title : posts?.title) ?? null,
  }));
  return { rows, notifiedReady };
}

/** Records that the client was emailed about these requests (never throws: only logged). */
export async function markRequestsNotified(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const { error } = await createAdminClient().from("client_feedback").update({ notified_at: new Date().toISOString() }).in("id", ids);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error("[admin] could not record the request email:", error instanceof Error ? error.message : error);
  }
}
