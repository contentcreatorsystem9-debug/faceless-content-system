"use server";

import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { onlyFaceFailed } from "@/lib/clip-checks/evaluate";
import { readEnv } from "@/lib/config";
import { confirmUpload, newWords, prepareUpload, removeClip, runClipCheckJob, startConsent } from "@/lib/consent-flow";
import { createClipStorage, createConsentStore } from "@/lib/consent-store";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { changeLabel, changesProblem, isChangeReason, MAX_CHANGE_ROUNDS } from "@/lib/video-changes";
import { notifyAdmins } from "@/lib/admin-notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isClientPreview } from "@/lib/customer-preview";
import type { checkClipTask } from "@/trigger/check-clip";

const idleFailure = "Something went wrong. Please try again in a minute.";
const reviewSchema = z.object({
  video_id: z.string().uuid(),
  decision: z.enum(["approve", "changes", "skip"]),
  reason: z.string().max(80).optional(),
  note: z.string().max(500).optional(),
});
const consentStartSchema = z.object({
  legal_name: z.string().trim().min(3).max(120),
  agree: z.literal("on"),
});
const clientFeedbackSchema = z.object({
  brand_id: z.string().uuid(),
  post_id: z.string().uuid().optional(),
  script_id: z.string().uuid().optional(),
  kind: z.enum(["plan_approved", "plan_change", "script_approved", "script_change", "profile_change", "profile_approved"]),
  message: z.string().trim().max(1000).optional(),
});

function formText(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function friendly(error: unknown): string {
  return error instanceof PlainError ? error.message : idleFailure;
}

export async function reviewVideoAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser("/dashboard/review");
  if (await isClientPreview()) return { status: "error", message: "Preview mode is read-only." };
  const parsed = reviewSchema.safeParse({
    video_id: formText(formData, "video_id"),
    decision: formText(formData, "decision"),
    reason: formText(formData, "reason") || undefined,
    note: formText(formData, "note") || undefined,
  });
  if (!parsed.success) return { status: "error", message: "Choose a valid review action." };
  if (parsed.data.decision === "changes") {
    const problem = changesProblem(parsed.data.reason, parsed.data.note);
    if (problem) return { status: "error", message: problem };
  } else if (parsed.data.reason) {
    return { status: "error", message: "That review action is not valid." };
  }

  try {
    const db = await createClient();
    // "changes" sends the same video back to the team (migration 20261204010000).
    const { data, error } =
      parsed.data.decision === "changes"
        ? await db.rpc("customer_request_video_changes", { p_video_id: parsed.data.video_id, p_reason: parsed.data.reason, p_note: parsed.data.note ?? null })
        : await db.rpc("customer_review_video", { p_video_id: parsed.data.video_id, p_decision: parsed.data.decision, p_reason: null, p_note: null });
    if (error) throw error;
    const outcome = (data as { outcome?: string } | null)?.outcome;
    const messages: Record<string, ActionState> = {
      approved: { status: "ok", message: "Approved. This video is now in your library." },
      changes_requested: { status: "ok", message: "Your team is updating this video. It will come back here for you to check." },
      limit: { status: "error", message: `You have used your ${MAX_CHANGE_ROUNDS} change rounds for this video. Approve it, or send your team a message.` },
      skipped: { status: "ok", message: "Skipped. This video will not be used." },
      already_reviewed: { status: "error", message: "This video has already been reviewed." },
      not_allowed: { status: "error", message: "This video is no longer available for review." },
      bad_input: { status: "error", message: "Choose a valid review action." },
      not_authenticated: { status: "error", message: "Please sign in again." },
    };
    const result = messages[outcome ?? ""] ?? { status: "error", message: idleFailure };
    if (outcome === "changes_requested" || outcome === "approved" || outcome === "skipped") await alertDecision(parsed.data.video_id, outcome, parsed.data.reason, parsed.data.note);
    if (result.status === "ok") {
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/review");
      revalidatePath("/dashboard/videos");
      revalidatePath("/dashboard/library");
      revalidatePath("/dashboard/calendar");
    }
    return result;
  } catch {
    return { status: "error", message: idleFailure };
  }
}

export async function submitClientFeedbackAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await requireUser("/dashboard");
  if (await isClientPreview()) return { status: "error", message: "Preview mode is read-only." };
  const parsed = clientFeedbackSchema.safeParse({
    brand_id: formText(formData, "brand_id"),
    post_id: formText(formData, "post_id") || undefined,
    script_id: formText(formData, "script_id") || undefined,
    kind: formText(formData, "kind"),
    message: formText(formData, "message") || undefined,
  });
  if (!parsed.success) return { status: "error", message: "Please check the request and try again." };
  if (["plan_change", "script_change", "profile_change"].includes(parsed.data.kind) && !parsed.data.message) {
    return { status: "error", message: "Add a short note so the team knows what to change." };
  }

  try {
    const db = await createClient();
    const { data, error } = await db.rpc("customer_submit_feedback", {
      p_brand_id: parsed.data.brand_id,
      p_post_id: parsed.data.post_id ?? null,
      p_script_id: parsed.data.script_id ?? null,
      p_kind: parsed.data.kind,
      p_message: parsed.data.message ?? null,
    });
    if (error) throw error;
    const outcome = (data as { outcome?: string } | null)?.outcome;
    const messages: Record<string, ActionState> = {
      saved: { status: "ok", message: SAVED_MESSAGES[parsed.data.kind] ?? "Thanks — your request has been sent to the team." },
      message_required: { status: "error", message: "Add a short note so the team knows what to change." },
      not_allowed: { status: "error", message: "This item is no longer available for feedback." },
      bad_input: { status: "error", message: "Please check the request and try again." },
      not_authenticated: { status: "error", message: "Please sign in again." },
    };
    const result = messages[outcome ?? ""] ?? { status: "error", message: idleFailure };
    if (outcome === "saved") {
      await alertChangeRequest(parsed.data.brand_id, parsed.data.kind, parsed.data.post_id ?? null, parsed.data.message ?? "");
    }
    if (result.status === "ok") {
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/calendar");
      revalidatePath("/dashboard/scripts");
      revalidatePath("/dashboard/consent");
      revalidatePath("/dashboard/brand");
    }
    return result;
  } catch {
    return { status: "error", message: idleFailure };
  }
}

const SAVED_MESSAGES: Record<string, string> = {
  script_approved: "Script approved. The team can now prepare your video.",
  plan_approved: "Plan approved. Thank you!",
  profile_approved: "Profile approved. The team will plan your content next.",
};
const CHANGE_KINDS: string[] = ["plan_change", "script_change", "profile_change"];
const CHANGE_LABELS: Record<string, string> = {
  plan_change: "asked to change a planned topic",
  script_change: "asked for script changes",
  profile_change: "asked for a brand profile update",
  plan_approved: "approved the content plan",
  script_approved: "approved a script",
  profile_approved: "approved the brand profile",
};

/**
 * The team hears about every decision on a video (owner, 4 Dec 2026; a change request is also in the
 * admin inbox and the QA queue already, put there by the database).
 */
async function alertDecision(videoId: string, outcome: "approved" | "changes_requested" | "skipped", reason: string | undefined, note: string | undefined): Promise<void> {
  try {
    const db = createAdminClient();
    const { data: video } = await db.from("videos").select("brand_id, post_id").eq("id", videoId).maybeSingle();
    if (!video) return;
    const [{ data: brand }, { data: post }] = await Promise.all([
      db.from("brands").select("name").eq("id", video.brand_id).maybeSingle(),
      video.post_id ? db.from("posts").select("title").eq("id", video.post_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const client = brand?.name ?? "A client";
    const about = `Post: ${post?.title ?? "(unknown)"}`;
    if (outcome !== "changes_requested") {
      const done = outcome === "approved";
      await notifyAdmins({
        brandId: video.brand_id as string,
        kind: "admin_notice",
        subject: `${done ? "Client approved a video" : "Client skipped a video"}: ${brand?.name ?? "a client"}`,
        lines: [`${client} ${done ? "approved a video. It is now in their library." : "skipped a video. It will not be used."}`, about],
      });
      return;
    }
    await notifyAdmins({
      brandId: video.brand_id as string,
      subject: `Changes requested: ${brand?.name ?? "a client"}`,
      lines: [
        `${client} asked for changes to a video.`,
        about,
        `Change: ${isChangeReason(reason) ? changeLabel(reason) : "not given"}`,
        ...(note ? [`In their words: ${note}`] : []),
        "",
        "The same video is back in the QA queue: re-edit it there and approve it. No new HeyGen video is needed for editing changes.",
      ],
    });
  } catch (error) {
    console.error("[dashboard] video decision alert failed:", error instanceof Error ? error.message : error);
  }
}

/** Audit fix 28: plan, script and profile change requests (and, since 1 Dec, approvals) reach the team by email. */
async function alertChangeRequest(brandId: string, kind: string, postId: string | null, message: string): Promise<void> {
  try {
    const db = createAdminClient();
    const [{ data: brand }, { data: post }] = await Promise.all([
      db.from("brands").select("name").eq("id", brandId).maybeSingle(),
      postId ? db.from("posts").select("title").eq("id", postId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const request = CHANGE_KINDS.includes(kind);
    await notifyAdmins({
      brandId,
      // Requests wait in the admin inbox (client_request); approvals are only news (admin_notice).
      kind: request ? "client_request" : "admin_notice",
      subject: `${request ? "Client request" : "Client approved"}: ${brand?.name ?? "a client"}`,
      lines: [
        `${brand?.name ?? "A client"} ${CHANGE_LABELS[kind] ?? "sent a request"}.`,
        ...(post?.title ? [`Post: ${post.title}`] : []),
        ...(message ? [`Message: ${message}`] : []),
        ...(kind === "script_approved" ? ["", "Next: open the client and press Make video."] : []),
      ],
    });
  } catch (error) {
    console.error("[dashboard] request alert failed:", error instanceof Error ? error.message : error);
  }
}

async function ownedBrand() {
  const user = await requireUser("/dashboard/consent");
  if (await isClientPreview()) throw new PlainError("Preview mode is read-only.");
  const db = await createClient();
  const { data, error } = await db.from("brands").select("id, name").eq("owner_id", user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) throw new PlainError("Your client workspace is not ready yet.");
  return { user, brand: data };
}

async function ownConsent(consentId: string) {
  if (!z.string().uuid().safeParse(consentId).success) throw new PlainError("Consent not found.");
  const { user, brand } = await ownedBrand();
  const store = createConsentStore();
  const consent = await store.getConsent(consentId);
  if (!consent || consent.brand_id !== brand.id) throw new PlainError("Consent not found.");
  return { user, brand, consent, store };
}

async function requestInfo() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}

export async function startCustomerConsentAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = consentStartSchema.safeParse({ legal_name: formText(formData, "legal_name"), agree: formText(formData, "agree") });
  if (!parsed.success) return { status: "error", message: "Enter the full name and tick the consent box." };
  try {
    const { user, brand } = await ownedBrand();
    const info = await requestInfo();
    await startConsent(
      { brandId: brand.id, legalName: parsed.data.legal_name, agreed: true, ip: info.ip, userAgent: info.userAgent, clientEmail: user.email },
      { store: createConsentStore() },
    );
  } catch (error) {
    return { status: "error", message: friendly(error) };
  }
  revalidatePath("/dashboard/consent");
  redirect("/dashboard/consent");
}

export type CustomerUploadTicket = { ok: true; path: string; token: string } | { ok: false; message: string };

export async function prepareCustomerConsentUploadAction(
  consentId: string,
  file: { name: string; type: string; size: number },
): Promise<CustomerUploadTicket> {
  try {
    const { consent } = await ownConsent(consentId);
    const ticket = await prepareUpload(consent.id, file, { store: createConsentStore(), storage: createClipStorage() });
    return { ok: true, ...ticket };
  } catch (error) {
    return { ok: false, message: friendly(error) };
  }
}

async function runCustomerChecks(consentId: string): Promise<ActionState> {
  const { consent, store } = await ownConsent(consentId);
  if (!consent.clip_path) throw new PlainError("Upload or record the clip first.");
  await store.updateConsent(consent.id, { clip_check_status: "pending", clip_check_error: null }, true);
  if (readEnv("TRIGGER_SECRET_KEY")) {
    const idempotencyKey = await idempotencyKeys.create([consent.id, consent.clip_path], { scope: "global" });
    await tasks.trigger<typeof checkClipTask>("check-clip", { consentId: consent.id, clipPath: consent.clip_path }, { idempotencyKey, idempotencyKeyTTL: "10m" });
    return { status: "ok", message: "Your recording was sent to your team. We are checking it now; this page updates by itself." };
  }
  const outcome = await runClipCheckJob(consent.id, consent.clip_path, { store, storage: createClipStorage() });
  if (outcome.status === "done" && outcome.passed) return { status: "ok", message: "Recording uploaded and all automatic checks passed." };
  if (outcome.status === "done" && onlyFaceFailed((await store.getConsent(consent.id))?.clip_checks)) {
    return { status: "ok", message: "Recording uploaded. Our team will take a look at it; you don't need to do anything now." };
  }
  if (outcome.status === "done") return { status: "error", message: "Recording uploaded, but a reshoot is needed. See the tips below." };
  return { status: "error", message: "The recording checks could not finish. Please try again." };
}

export async function confirmCustomerConsentUploadAction(consentId: string, objectPath: string): Promise<ActionState> {
  try {
    const { brand } = await ownConsent(consentId);
    await confirmUpload(consentId, objectPath, { store: createConsentStore(), storage: createClipStorage() });
    const result = await runCustomerChecks(consentId);
    // The team hears about every new recording (they approve it on the consent page).
    await notifyAdmins({
      brandId: brand.id,
      kind: "admin_notice",
      subject: `Recording uploaded: ${brand.name}`,
      lines: [
        `${brand.name} uploaded their consent recording.`,
        onlyFaceFailed((await createConsentStore().getConsent(consentId))?.clip_checks)
          ? "Automatic checks: the AI is not sure about the face. Please watch it and decide (Approve anyway or Reject)."
          : `Automatic checks: ${result.status === "ok" ? "passed or still running" : "a reshoot may be needed"}.`,
        "",
        "Next: open the client → Consent clip and twin, watch it, then approve or reject.",
      ],
    });
    revalidatePath("/dashboard/consent");
    return result;
  } catch (error) {
    return { status: "error", message: friendly(error) };
  }
}

export async function newCustomerConsentWordsAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const consentId = formText(formData, "consent_id");
  try {
    const { consent, store } = await ownConsent(consentId ?? "");
    await newWords(consent.id, { store });
    revalidatePath("/dashboard/consent");
    return { status: "ok", message: "New recording words are ready for 30 minutes." };
  } catch (error) {
    return { status: "error", message: friendly(error) };
  }
}

/** "Wrong video? Remove it": deletes the client's own uploaded recording so a new one can be sent. */
export async function removeCustomerConsentClipAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const { consent, store } = await ownConsent(formText(formData, "consent_id") ?? "");
    await removeClip(consent.id, { store, storage: createClipStorage() });
    revalidatePath("/dashboard/consent");
    return { status: "ok", message: "Video removed. You can record or upload a new one now." };
  } catch (error) {
    return { status: "error", message: friendly(error) };
  }
}

export async function recheckCustomerConsentAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const consentId = formText(formData, "consent_id");
    const result = await runCustomerChecks(consentId ?? "");
    revalidatePath("/dashboard/consent");
    return result;
  } catch (error) {
    return { status: "error", message: friendly(error) };
  }
}
