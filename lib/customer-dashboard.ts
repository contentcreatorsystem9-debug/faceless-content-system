import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isReadOnlyPortal } from "@/lib/customer-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { adminPortalRedirect, isPreviewBrandId, previewBrandId } from "@/lib/customer-preview";

export type CustomerPost = {
  id: string;
  scheduled_for: string;
  pillar: string | null;
  title: string;
  status: string;
  /** Audit fix 27: when the client approved the plan for this post (null = not approved / changed since). */
  plan_approved_at: string | null;
  /** Customer-safe columns only (migration 20261130010000): no status_reason, spoken_text or qa_status. */
  scripts: Array<{ id: string; version: number; display_text: string | null }>;
};

export type CustomerVideo = {
  id: string;
  post_id: string | null;
  status: string;
  duration_s: number | null;
  /** Audit fix 29: set when the client pressed Approve. */
  customer_approved_at: string | null;
  created_at: string;
};

export type CustomerWorkspace = {
  user: { id: string; email: string; isAdmin: boolean };
  profile: { plan: string | null; full_name: string | null } | null;
  brand:
    | ({ id: string; name: string; niche: string | null; posts_per_week: number; autopilot_level: string } & {
        client_form_requested_at: string | null;
        client_form_submitted_at: string | null;
        profile_sent_at: string | null;
        profile_approved_at: string | null;
      })
    | null;
  posts: CustomerPost[];
  videos: CustomerVideo[];
  reviewedVideoIds: string[];
  consent: { admin_status: string; heygen_consent_status: string | null } | null;
  /** Change requests the team has not resolved yet (plan_change / script_change per post). */
  openRequests: { post_id: string | null; kind: string }[];
  /** One per "Suggest changes" the client has sent (post ids), open or done. */
  changeRounds: string[];
  preview: boolean;
};

/** Customer-scoped read model. Supabase RLS limits every query to the signed-in owner's rows. */
export async function getCustomerWorkspace(): Promise<CustomerWorkspace> {
  const user = await requireUser("/dashboard");
  const requestedPreview = await previewBrandId();
  const elsewhere = adminPortalRedirect(user, requestedPreview);
  if (elsewhere) redirect(elsewhere);
  // Admins (the laptop bypass user is an admin too) only ever get the read-only preview.
  const preview = isReadOnlyPortal(user);
  const db = preview ? createAdminClient() : await createClient();
  let brandQuery = db.from("brands").select("id, owner_id, name, niche, posts_per_week, autopilot_level, client_form_requested_at, client_form_submitted_at, profile_sent_at, profile_approved_at").order("created_at", { ascending: true }).limit(1);
  if (preview && isPreviewBrandId(requestedPreview)) brandQuery = brandQuery.eq("id", requestedPreview);
  if (!preview) brandQuery = brandQuery.eq("owner_id", user.id);
  const brandResult = await brandQuery.maybeSingle();
  if (brandResult.error) throw new Error(`Could not load your workspace: ${brandResult.error.message}`);
  const brandRecord = brandResult.data as (NonNullable<CustomerWorkspace["brand"]> & { owner_id: string }) | null;
  const profileResult = await db.from("profiles").select("plan, full_name").eq("id", brandRecord?.owner_id ?? user.id).maybeSingle();
  if (profileResult.error) throw new Error(`Could not load your profile: ${profileResult.error.message}`);
  if (!brandRecord) return { user, profile: profileResult.data, brand: null, posts: [], videos: [], reviewedVideoIds: [], consent: null, openRequests: [], changeRounds: [], preview };
  const { owner_id: _ownerId, ...brand } = brandRecord;

  const [postsResult, videosResult, consentResult, reviewedResult, requestsResult, roundsResult] = await Promise.all([
    db.from("posts").select("id, scheduled_for, pillar, title, status, plan_approved_at, scripts(id, version, display_text)").eq("brand_id", brand.id).order("scheduled_for", { ascending: true }).limit(120),
    // These are the customer-granted columns only. Storage paths stay server-only;
    // the signed URL route verifies ownership before reading final_path.
    // Customers may not read (or filter on) videos.kind: their row policy already hides likeness
    // tests. Only the admin preview (secret key, sees every row) filters on kind itself.
    (preview
      ? db.from("videos").select("id, post_id, status, duration_s, customer_approved_at, created_at").eq("brand_id", brand.id).eq("kind", "post")
      : db.from("videos").select("id, post_id, status, duration_s, customer_approved_at, created_at").eq("brand_id", brand.id)
    ).order("created_at", { ascending: false }).limit(100),
    db.from("consents").select("admin_status, heygen_consent_status").eq("brand_id", brand.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // The emergency preview bypass has no Supabase auth session, so an RPC
    // granted only to authenticated would correctly reject it. Keep the
    // preview shell usable; real customer sessions load the review IDs.
    preview ? Promise.resolve({ data: [], error: null }) : db.rpc("customer_reviewed_video_ids"),
    // client_feedback is server only (customers cannot read it): read just the open requests of
    // THIS brand, which the query above already proved is the viewer's own (or the admin preview's).
    createAdminClient().from("client_feedback").select("post_id, kind").eq("brand_id", brand.id).eq("status", "open"),
    createAdminClient().from("client_feedback").select("post_id").eq("brand_id", brand.id).eq("kind", "video_changes"),
  ]);
  if (postsResult.error) throw new Error(`Could not load your content plan: ${postsResult.error.message}`);
  if (videosResult.error) throw new Error(`Could not load your videos: ${videosResult.error.message}`);
  if (consentResult.error) throw new Error(`Could not load your consent status: ${consentResult.error.message}`);
  if (reviewedResult.error) throw new Error(`Could not load your review status: ${reviewedResult.error.message}`);
  if (requestsResult.error) throw new Error(`Could not load your requests: ${requestsResult.error.message}`);

  return {
    user,
    profile: profileResult.data,
    brand,
    posts: (postsResult.data ?? []) as CustomerPost[],
    videos: ((videosResult.data ?? []) as Array<CustomerVideo & { duration_s: string | number | null }>).map((video) => ({
      ...video,
      duration_s: video.duration_s === null ? null : Number(video.duration_s),
    })),
    reviewedVideoIds: ((reviewedResult.data ?? []) as Array<{ video_id: string }>).map((row) => row.video_id),
    consent: consentResult.data,
    openRequests: (requestsResult.data ?? []) as { post_id: string | null; kind: string }[],
    changeRounds: ((roundsResult.data ?? []) as { post_id: string | null }[]).flatMap((row) => (row.post_id ? [row.post_id] : [])),
    preview,
  };
}

export function latestCustomerScript(post: CustomerPost): CustomerPost["scripts"][number] | null {
  return [...post.scripts].sort((a, b) => b.version - a.version)[0] ?? null;
}

/**
 * What the client reads for a post or video status, one step at a time (1 Dec e2e test: "Being
 * made" showed right after approving a script, before any video had started).
 */
const CUSTOMER_STEPS: Record<string, { label: string; tone: StatusTone }> = {
  planned: { label: "Planned", tone: "muted" },
  scripting: { label: "Script being written", tone: "muted" },
  script_review: { label: "Script ready for you", tone: "action" },
  needs_you: { label: "Needs your attention", tone: "action" },
  approved: { label: "Script approved · video next", tone: "progress" },
  queued: { label: "Video in line", tone: "progress" },
  rendering: { label: "Video being made", tone: "progress" },
  rendered: { label: "Video being made", tone: "progress" },
  audio_qa: { label: "Quality check", tone: "check" },
  editing: { label: "Being edited", tone: "check" },
  final_qa: { label: "Quality check", tone: "check" },
  team_review: { label: "Final quality check", tone: "check" },
  ready: { label: "Ready to watch", tone: "done" },
  posted: { label: "Posted", tone: "done" },
  delivered: { label: "Delivered", tone: "done" },
  skipped: { label: "Skipped", tone: "muted" },
  failed: { label: "Being fixed", tone: "check" },
  problem: { label: "Being fixed", tone: "check" },
};

export type StatusTone = "muted" | "action" | "progress" | "check" | "done";

export function customerStatus(status: string): string {
  return CUSTOMER_STEPS[status]?.label ?? "In progress";
}

/** Pill colours per step: grey planned, accent when it is the client's turn, blue while made, amber in checks, green done. */
export function customerStatusClass(status: string): string {
  const tone = CUSTOMER_STEPS[status]?.tone ?? "muted";
  return {
    muted: "border-border text-muted-foreground",
    action: "border-primary/40 bg-primary/10 text-primary font-medium",
    progress: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200",
    check: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200",
    done: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
  }[tone];
}

/** Post statuses after the script was approved (by the client or the team): the topic is settled too. */
export const AFTER_SCRIPT_APPROVAL = ["approved", "rendering", "audio_qa", "editing", "final_qa", "team_review", "ready", "posted", "delivered"];

/** The client approved this topic: on the plan, or by approving its script later. */
export function topicApproved(post: Pick<CustomerPost, "plan_approved_at" | "status">): boolean {
  return Boolean(post.plan_approved_at) || AFTER_SCRIPT_APPROVAL.includes(post.status);
}

/** Audit fix 29/31: what the client sees for one of their videos. */
export function customerVideoState(video: Pick<CustomerVideo, "status" | "customer_approved_at">): "approved" | "needs_review" | "in_progress" | "skipped" {
  if (video.status === "skipped") return "skipped";
  if (video.status !== "ready") return "in_progress";
  return video.customer_approved_at ? "approved" : "needs_review";
}

/** Audit fix 27: every upcoming planned post approved by the client (and at least one exists). */
export function planFullyApproved(posts: Pick<CustomerPost, "status" | "plan_approved_at">[]): boolean {
  const planned = posts.filter((post) => ["planned", "scripting", "script_review"].includes(post.status));
  return planned.length > 0 && planned.every((post) => post.plan_approved_at !== null);
}

export function dateLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

/** True when the client asked for a change of this kind on this post and the team has not resolved it yet. */
export function hasOpenRequest(requests: { post_id: string | null; kind: string }[], postId: string, kind: "plan_change" | "script_change"): boolean {
  return requests.some((r) => r.post_id === postId && r.kind === kind);
}
