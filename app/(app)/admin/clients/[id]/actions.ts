"use server";

import { revalidatePath } from "next/cache";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { getBrand } from "@/lib/brands";
import { profileFromFormData, profileProblem, saveBrandVersion, type ProfileActionState } from "@/lib/brand-versions";
import { runClaudeTask } from "@/lib/claude";
import type { ActionState } from "@/lib/plain-error";
import { createMonthlyPlan, planStartDate } from "@/lib/planner";
import { localDateString, timezoneFor } from "@/lib/posting-times";
import {
  getOwnerPlan,
  getPost,
  getScriptForChecks,
  insertPosts,
  lastPlannedDate,
  loadPlanSettings,
  saveFirstScript,
  savePostProblem,
} from "@/lib/posts";
import { canRunChecks, latestScript } from "@/lib/qa/can-run-checks";
import { rewriteAnywayInput, rewriteScriptAnyway } from "@/lib/qa/script-override";
import { runScriptChecks, type ScriptChecksResult } from "@/lib/qa/script-pipeline";
import type { ScriptReviewDecision } from "@/lib/qa/script-review";
import { createScriptReviewStore } from "@/lib/qa/script-review-store";
import { createQaStore } from "@/lib/qa/store";
import { maxSecondsFor, writeScriptForPost } from "@/lib/scripts";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyClient } from "@/lib/admin-notify";
import { markRequestsNotified } from "@/lib/client-feedback-store";
import { z } from "zod";

const NOT_FOUND = { status: "error", message: "Client not found." } as const satisfies ActionState;

/** "Write profile": Claude (MAIN) writes profile_md and 4 to 6 pillars, saved as a new version. */
export async function generateBrandProfile(brandId: string, _prev: ProfileActionState): Promise<ProfileActionState> {
  await requireAdmin();
  try {
    const brand = await getBrand(brandId);
    if (!brand) return NOT_FOUND;
    const profile = await runClaudeTask("brand_profile", { brand, input: {} });
    const version = await saveBrandVersion(createAdminClient(), brand.id, profile, "generated");
    revalidateProfile(brand.id);
    return { status: "ok", message: `Profile version ${version} saved.` };
  } catch (error) {
    logAdminError("[admin] write profile failed", { brandId }, error);
    return {
      status: "error",
      message: plainAdminMessage(error, "Couldn't write the profile. Please try again in a minute."),
    };
  }
}

/** "Plan next 4 weeks": our code picks the slots, Claude (PLANNER) fills them, we save planned posts. */
export async function planNextFourWeeks(brandId: string, _prev: ActionState): Promise<ActionState> {
  await requireAdmin();
  try {
    const brand = await getBrand(brandId);
    if (!brand) return NOT_FOUND;
    const timezone = timezoneFor(brand.audience_countries);
    const [settings, lastDate] = await Promise.all([loadPlanSettings(), lastPlannedDate(brand.id, timezone)]);
    const startDate = planStartDate(localDateString(new Date(), timezone), lastDate);
    const rows = await createMonthlyPlan({
      brand,
      startDate,
      settings,
      runPlan: (ctx) => runClaudeTask("plan", ctx),
    });
    await insertPosts(rows);
    revalidatePath(`/admin/clients/${brand.id}`);
    const first = shortDate(localDateString(new Date(rows[0].scheduled_for), timezone));
    const last = shortDate(localDateString(new Date(rows[rows.length - 1].scheduled_for), timezone));
    return { status: "ok", message: `Planned ${rows.length} posts from ${first} to ${last}.` };
  } catch (error) {
    logAdminError("[admin] plan failed", { brandId }, error);
    return {
      status: "error",
      message: plainAdminMessage(error, "Couldn't plan the next 4 weeks. Please try again in a minute."),
    };
  }
}

/** One sentence for where the post went after the checks. */
const CHECK_OUTCOME: Record<ScriptChecksResult["outcome"], string> = {
  script_review: "Checked: ready for script review.",
  approved: "Checked and approved.",
  team_review: "It failed the checks after one rewrite and is in the team queue.",
  needs_you: "It failed the checks after one rewrite; the client sees “Needs you”.",
  // p5-b1 (Rowan 7): a newer version of the script exists; it is checked on its own.
  superseded: "A newer version of this script exists, so this check changed nothing. Reload the page.",
};

/** "Write script" for one planned post: Claude (MAIN) writes it, our code checks the length, we save version 1, then Gates 1 and 2 run. */
export async function writeScript(postId: string, _prev: ActionState): Promise<ActionState> {
  await requireAdmin();
  let written: string | null = null;
  try {
    const post = await getPost(postId);
    if (!post) return { status: "error", message: "Post not found." };
    if (post.status !== "planned") return { status: "error", message: "This post already has a script." };
    const brand = await getBrand(post.brand_id);
    if (!brand) return NOT_FOUND;
    const maxSeconds = maxSecondsFor(await getOwnerPlan(brand.owner_id));
    const row = await writeScriptForPost({
      brand,
      post,
      maxSeconds,
      runScript: (ctx) => runClaudeTask("script", ctx),
    });
    const id = await saveFirstScript(row);
    written = `Script written (about ${Math.round(row.est_seconds)} seconds).`;
    revalidatePath(`/admin/clients/${brand.id}`);
    const checks = await runScriptChecks({
      brand,
      postId: post.id,
      script: { ...row, id, spoken_text: null },
      maxSeconds,
      run: runClaudeTask,
      store: createQaStore(),
    });
    revalidatePath(`/admin/clients/${brand.id}`);
    return { status: "ok", message: `${written} ${CHECK_OUTCOME[checks.outcome]}` };
  } catch (error) {
    logAdminError(written ? "[admin] script checks failed" : "[admin] write script failed", { postId }, error);
    await saveProblem(postId, written ? CHECKS_UNFINISHED_AFTER_WRITE : WRITE_FAILED);
    if (written) {
      const why = plainAdminMessage(error, "something went wrong.");
      return { status: "error", message: `Script written, but the checks didn't finish: ${why} Press “Run checks” to try again.` };
    }
    return {
      status: "error",
      message: plainAdminMessage(error, "Couldn't write the script. Please try again in a minute."),
    };
  }
}

/** Plain sentences saved on the post (status_reason) when an action stops half-way. Never provider text. */
const WRITE_FAILED = "Couldn't write the script. Press “Write script” to try again.";
const CHECKS_UNFINISHED_AFTER_WRITE = "Script written, but the checks didn't finish. Press “Run checks” to try again.";
const CHECKS_UNFINISHED = "The checks didn't finish. Press “Run checks” to try again.";
const STALE_VERSION = "A newer version of this script exists, so refresh the page and check that one.";

/** Saves the problem on the post; if even that fails, only log it (the admin still gets the plain message). */
async function saveProblem(postId: string, reason: string): Promise<void> {
  try {
    await savePostProblem(postId, reason);
  } catch (error) {
    logAdminError("[admin] saving the post's problem failed", { postId }, error);
  }
}

/** "Run checks": Gates 1 and 2 when canRunChecks says the post's latest script needs them (same rule as the page). */
export async function checkScript(scriptId: string, _prev: ActionState): Promise<ActionState> {
  await requireAdmin();
  let postId: string | null = null;
  try {
    const found = await getScriptForChecks(scriptId);
    if (!found) return { status: "error", message: "Script not found." };
    const { script, post, versions } = found;
    // A stale tab may submit an older version: point the admin at the newer one.
    if (latestScript(versions)?.id !== script.id) return { status: "error", message: STALE_VERSION };
    if (!canRunChecks(versions, post)) return { status: "error", message: "This script has already been checked." };
    postId = post.id;
    const brand = await getBrand(post.brand_id);
    if (!brand) return NOT_FOUND;
    const maxSeconds = maxSecondsFor(await getOwnerPlan(brand.owner_id));
    const checks = await runScriptChecks({
      brand,
      postId: post.id,
      script,
      maxSeconds,
      run: runClaudeTask,
      store: createQaStore(),
    });
    revalidatePath(`/admin/clients/${brand.id}`);
    return { status: "ok", message: CHECK_OUTCOME[checks.outcome] };
  } catch (error) {
    logAdminError("[admin] script checks failed", { scriptId }, error);
    if (postId) await saveProblem(postId, CHECKS_UNFINISHED);
    return {
      status: "error",
      message: plainAdminMessage(error, "Couldn't run the checks. Please try again in a minute."),
    };
  }
}

/** Admin review of a managed client's latest, already-checked script. */
export async function reviewScriptAction(
  scriptId: string,
  decision: ScriptReviewDecision,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const note = String(formData.get("note") ?? "").trim();
  if (decision === "approve" && formData.get("confirm_review") !== "yes") {
    return { status: "error", message: "Confirm that you reviewed the script first." };
  }
  if (decision === "changes_requested" && note.length < 3) {
    return { status: "error", message: "Add a short note about what should change." };
  }
  try {
    const found = await getScriptForChecks(scriptId);
    if (!found) return { status: "error", message: "Script not found." };
    const outcome = await createScriptReviewStore().review({
      scriptId,
      decision,
      note: note || null,
      admin: admin.email || "unknown admin",
    });
    revalidatePath(`/admin/clients/${found.post.brand_id}`);
    if (outcome === "approved") return { status: "ok", message: "Script approved. Create video is now available." };
    if (outcome === "changes_requested") return { status: "ok", message: "Changes saved. Use Rewrite when the script needs another version." };
    if (outcome === "not_latest") return { status: "error", message: "A newer script version exists. Refresh the page and review that version." };
    if (outcome === "not_in_review") return { status: "error", message: "This script is not waiting for review." };
    if (outcome === "not_ready") return { status: "error", message: "Only a script that passed its checks can be approved." };
    return { status: "error", message: "Script could not be reviewed." };
  } catch (error) {
    logAdminError("[admin] script review failed", { scriptId, decision }, error);
    return { status: "error", message: plainAdminMessage(error, "Couldn't save the script review. Please try again in a minute.") };
  }
}

/**
 * p5-a "Rewrite anyway": the admin override of "no rewrite once the post has left scripting".
 * requireAdmin first; zod checks the reason + confirm box before any Claude call. The database
 * saves the new version, moves the post back to scripting and writes the audit row (who, why)
 * in one transaction (rpc insert_script_version); then Gates 1 and 2 run as usual.
 */
export async function rewriteAnyway(scriptId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = rewriteAnywayInput.safeParse({ reason: formData.get("reason") ?? "", confirm: formData.get("confirm") ?? "" });
  if (!input.success) return { status: "error", message: input.error.issues[0]?.message ?? "Check the form." };
  try {
    const found = await getScriptForChecks(scriptId);
    if (!found) return { status: "error", message: "Script not found." };
    const { script, post, versions } = found;
    if (latestScript(versions)?.id !== script.id) return { status: "error", message: STALE_VERSION };
    const brand = await getBrand(post.brand_id);
    if (!brand) return NOT_FOUND;
    const maxSeconds = maxSecondsFor(await getOwnerPlan(brand.owner_id));
    const checks = await rewriteScriptAnyway({
      brand,
      postId: post.id,
      postStatus: post.status,
      script,
      adminEmail: admin.email || "unknown admin",
      reason: input.data.reason,
      maxSeconds,
      run: runClaudeTask,
      store: createQaStore(),
    });
    // The client's open "change this script" notes for this post are now handled; when the new
    // version is waiting for them, they hear about it (a failing check goes to the team first).
    const closed = await resolveClientRequests(post.id, "script_change", admin.email || "unknown admin");
    if (closed.length > 0 && checks.outcome === "script_review") {
      const emailed = await notifyClient({
        brandId: brand.id,
        subject: "Your script has been updated",
        lines: [`We rewrote "${post.title}" with your note.`, "Please read the new version, then approve it or tell us what else to change."],
        path: "/dashboard/scripts",
      });
      if (emailed) await markRequestsNotified(closed);
    }
    revalidatePath(`/admin/clients/${brand.id}`);
    return { status: "ok", message: `Rewritten (version ${checks.script.version}). ${CHECK_OUTCOME[checks.outcome]}` };
  } catch (error) {
    logAdminError("[admin] rewrite anyway failed", { scriptId }, error);
    return { status: "error", message: plainAdminMessage(error, "Couldn't rewrite the script. Please try again in a minute.") };
  }
}

/** "2026-12-07" → "7 Dec". */
function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Saves the admin's edit of the profile and pillars as a new version. */
export async function saveProfileEdit(
  brandId: string,
  prev: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  const admin = await requireAdmin();
  const values = profileFromFormData(formData);
  const attempt = (prev.attempt ?? 0) + 1;

  const problem = profileProblem(values);
  if (problem) return { status: "error", message: problem, values, attempt };

  try {
    const brand = await getBrand(brandId);
    if (!brand) return NOT_FOUND;
    const version = await saveBrandVersion(createAdminClient(), brand.id, values, "edited");
    // The client's open "change my profile" notes are now handled. They hear about it when the
    // team presses Send profile to client (or Email client on the Requests tab).
    const closed = await resolveProfileRequests(brand.id, admin.email || "unknown admin");
    revalidateProfile(brand.id);
    const told = closed > 0 ? " The client's change request is marked done: press Send profile to client to tell them." : "";
    return { status: "ok", message: `Saved as version ${version}. The client now sees this version on Your brand.${told}` };
  } catch (error) {
    logAdminError("[admin] save profile failed", { brandId }, error);
    return {
      status: "error",
      message: plainAdminMessage(error, "Couldn't save the profile. Please try again in a minute."),
      values,
      attempt,
    };
  }
}

/** The pages that show the profile: the client overview, its Profile tab and the client's Your brand. */
function revalidateProfile(brandId: string) {
  revalidatePath(`/admin/clients/${brandId}`);
  revalidatePath(`/admin/clients/${brandId}/profile`);
  revalidatePath(`/admin/clients/${brandId}/requests`);
  revalidatePath("/dashboard/brand");
}

/** Marks the client's open profile change requests as done; returns how many (never throws). */
async function resolveProfileRequests(brandId: string, adminEmail: string): Promise<number> {
  try {
    const { data, error } = await createAdminClient()
      .from("client_feedback")
      .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: adminEmail })
      .eq("brand_id", brandId)
      .eq("kind", "profile_change")
      .eq("status", "open")
      .select("id");
    if (error) throw error;
    return data?.length ?? 0;
  } catch (error) {
    logAdminError("[admin] could not resolve profile requests", { brandId }, error);
    return 0;
  }
}

/**
 * Marks the client's open requests of one kind on one post as done. Returns the ids it closed
 * (none when there were none, or on a failure, which is only logged: the main change is saved).
 */
async function resolveClientRequests(postId: string, kind: "plan_change" | "script_change", adminEmail: string): Promise<string[]> {
  try {
    const { data, error } = await createAdminClient()
      .from("client_feedback")
      .update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: adminEmail })
      .eq("post_id", postId)
      .eq("kind", kind)
      .eq("status", "open")
      .select("id");
    if (error) throw error;
    return (data ?? []).map((row) => row.id as string);
  } catch (error) {
    logAdminError("[admin] could not resolve client requests", { postId, kind }, error);
    return [];
  }
}

/** Post statuses in which the admin may still change the topic (no video started yet). */
const TOPIC_EDITABLE = ["planned", "scripting", "script_review", "needs_you"];

const topicInput = z.object({
  postId: z.string().uuid(),
  title: z.string().trim().min(3, "The topic needs at least 3 characters.").max(120, "The topic is too long (120 characters at most)."),
  hook: z.string().trim().max(300, "The opening line is too long (300 characters at most)."),
});

/**
 * Admin → content plan → "Edit topic": changes a planned post's title and opening line before its
 * script is written (afterwards the script would no longer match). The client's open topic request
 * for that post is marked done; the client then sees the new topic and can approve it.
 */
export async function editTopicAction(postId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const input = topicInput.safeParse({ postId, title: formData.get("title") ?? "", hook: formData.get("hook") ?? "" });
  if (!input.success) return { status: "error", message: input.error.issues[0]?.message ?? "Check the topic." };
  try {
    const db = createAdminClient();
    const { data: post, error } = await db.from("posts").select("id, brand_id, status, scripts(id)").eq("id", input.data.postId).maybeSingle();
    if (error) throw error;
    if (!post) return { status: "error", message: "Post not found." };
    // Only before the video is made: the topic can change while the script is planned or in review.
    if (!TOPIC_EDITABLE.includes(post.status as string)) {
      return { status: "error", message: "This post's video is already being made, so its topic can't change now." };
    }
    const saved = await db
      .from("posts")
      .update({ title: input.data.title, hook: input.data.hook || null, plan_approved_at: null })
      .eq("id", post.id)
      .in("status", TOPIC_EDITABLE);
    if (saved.error) throw saved.error;
    const closed = await resolveClientRequests(post.id, "plan_change", admin.email || "unknown admin");
    if (closed.length > 0) {
      const emailed = await notifyClient({
        brandId: post.brand_id as string,
        subject: "We changed the topic you asked about",
        lines: [`New topic: ${input.data.title}`, "Have a look in your content plan, then approve it or tell us what else to change."],
        path: "/dashboard/calendar",
      });
      if (emailed) await markRequestsNotified(closed);
    }
    revalidatePath(`/admin/clients/${post.brand_id as string}`);
    const hasScript = ((post.scripts as { id: string }[] | null) ?? []).length > 0;
    return {
      status: "ok",
      message: hasScript
        ? "Topic saved. The script was written for the old topic: use Rewrite with AI so it matches."
        : "Topic saved. The client sees the new topic and can approve it.",
    };
  } catch (error) {
    logAdminError("[admin] edit topic failed", { postId }, error);
    return { status: "error", message: plainAdminMessage(error, "Couldn't save the topic. Please try again.") };
  }
}
/**
 * Rename the client (owner, 5 Dec 2026: there was no way to change a name from the admin). Admin FIRST,
 * then zod. Only brands.name changes; the profile text keeps whatever words it already has.
 */
export async function renameClientAction(brandId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = z
    .object({ name: z.string().trim().min(1, "Enter the client's name.").max(80, "The name is too long (80 characters at most).") })
    .safeParse({ name: formData.get("name") ?? "" });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the name." };
  try {
    const brand = await getBrand(brandId);
    if (!brand) return NOT_FOUND;
    const { error } = await createAdminClient().from("brands").update({ name: parsed.data.name }).eq("id", brand.id);
    if (error) throw error;
    revalidatePath(`/admin/clients/${brand.id}`, "layout");
    return {
      status: "ok",
      message: brand.profile_md?.includes(brand.name)
        ? `Saved. The profile text still says "${brand.name}" in places: change it below so new scripts use the new name.`
        : "Saved.",
    };
  } catch (error) {
    logAdminError("[admin] rename client failed", { brandId }, error);
    return { status: "error", message: plainAdminMessage(error, "Couldn't save the name. Please try again in a minute.") };
  }
}
