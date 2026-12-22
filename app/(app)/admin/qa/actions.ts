"use server";

import { tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { tellClientVideoApproved } from "@/lib/video-changes-store";
import { confirmPlanSlot } from "@/lib/plan-slots";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { humanReviewFromForm, reviewQueuedVideo } from "@/lib/qa/human-review";
import { createHumanReviewStore } from "@/lib/qa/queue-store";
import { runClaudeTask } from "@/lib/claude";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import { trackLabel } from "@/lib/music-store";
import { proposeRevision, startEditAnyway, startRevision, LOOK_APPLIED } from "@/lib/qa/revision";
import { previewFromForm, startFromForm, type RevisionState } from "@/lib/qa/revision-form";
import { ACTION_LABELS } from "@/lib/scene-revision";
import type { editVideoTask } from "@/trigger/edit-video";
import { brollAppliedMessage, cardsAppliedMessage, NEW_BROLL_STARTED } from "@/lib/card-fix";

// p5-b3: Admin → QA queue → Approve / Reject (Gate 6). Admin FIRST, then zod (approve: every
// checklist box; reject: a reason), then rpc review_queued_video (only a video still in the queue,
// so a double submit changes nothing; qa_reports gate 'human' + audit row in one transaction).
export async function reviewVideoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = humanReviewFromForm(formData);
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Please check the form." };
  try {
    const message = await reviewQueuedVideo(parsed.data, {
      store: createHumanReviewStore(),
      adminEmail: admin.email,
      confirmPlanSlot,
      // "Video ready", or "your video was updated" when the client had asked for changes.
      notifyVideoReady: (brandId) => tellClientVideoApproved(parsed.data.videoId, brandId, admin.email),
    });
    revalidatePath("/admin/qa");
    return { status: "ok", message };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] QA queue review failed", { videoId: parsed.data.videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "Something went wrong. Please try again in a minute.") };
  }
}

// Re-edit with comments (lib/qa/revision.ts). Admin FIRST, then the form is parsed.
export async function previewRevisionAction(_prev: RevisionState, formData: FormData): Promise<RevisionState> {
  await requireAdmin();
  const input = previewFromForm(formData);
  if (!input) return { status: "error", message: "Please check the form." };
  try {
    const proposal = await proposeRevision(input, { store: createPipelineStore(), run: (task, ctx) => runClaudeTask(task, ctx) });
    const lines = proposal.changes.map(
      (c) => `Scene ${c.scene}: ${ACTION_LABELS[c.action]}${c.search ? ` (${c.search})` : ""}${c.text ? ` "${c.text}"` : ""}`,
    );
    if (proposal.music) lines.push(`Background music: ${trackLabel(proposal.music)}`);
    if (proposal.volume) lines.push(`Music volume: ${proposal.volume}%`);
    const something = proposal.changes.length > 0 || Boolean(proposal.music) || Boolean(proposal.volume);
    const message = [proposal.summary, proposal.cannot ? `Editing cannot do: ${proposal.cannot}` : ""].filter(Boolean).join(" ");
    return {
      status: something ? "ok" : "error",
      message: message || (something ? "Check the list, then start." : "Nothing to change was found. Pick a change next to a scene."),
      proposal: { ...proposal, comment: input.comment, lines },
    };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] re-edit preview failed", { videoId: input.videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "The comment could not be read. Please try again.") };
  }
}

export async function startRevisionAction(_prev: RevisionState, formData: FormData): Promise<RevisionState> {
  const admin = await requireAdmin();
  const input = startFromForm(formData);
  if (!input) return { status: "error", message: "Please press “See what will change” again." };
  try {
    await startRevision(
      { ...input, admin: admin.email },
      {
        store: createPipelineStore(),
        start: async (job, key) => {
          await tasks.trigger<typeof editVideoTask>("edit-video", job, { idempotencyKey: `${key}-${Date.now()}` });
        },
      },
    );
    revalidatePath("/admin/qa");
    const applied = [input.music ? trackLabel(input.music) : "", input.volume ? `volume ${input.volume}%` : ""].filter(Boolean).join(", ");
    return {
      status: "ok",
      message: input.look
        ? LOOK_APPLIED
        : input.renew
        ? NEW_BROLL_STARTED
        : input.broll
        ? brollAppliedMessage(input.broll)
        : input.cards
        ? cardsAppliedMessage(input.cards)
        : input.words
        ? "Words on screen applied. The video is being drawn again (a few minutes), with the same clips and music. No AI and no HeyGen."
        : input.face
        ? "Face position applied. The video is being drawn again (a few minutes), with the same clips and music."
        : input.changes.length === 0
          ? `Music applied (${applied}). Only the sound is being changed, so it takes a minute or two; the video then comes back to this queue.`
          : "Re-edit started. It shows with its percent at the top of this page and comes back here when done.",
    };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] re-edit failed to start", { videoId: input.videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "The re-edit could not be started. Please try again.") };
  }
}

// "Sound is fine, edit it" (lib/qa/revision.ts startEditAnyway): only after the admin ticked that
// they listened to the whole render. Admin FIRST, then the form.
export async function editAnywayAction(videoId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  if (formData.get("confirm_listened") !== "yes") return { status: "error", message: "Listen to the whole video first, then tick the box." };
  try {
    await startEditAnyway(
      { videoId, admin: admin.email },
      {
        store: createPipelineStore(),
        start: async (job, key) => {
          await tasks.trigger<typeof editVideoTask>("edit-video", job, { idempotencyKey: `${key}-${Date.now()}` });
        },
      },
    );
    revalidatePath("/admin/qa");
    return { status: "ok", message: "Edit started. It shows with its percent at the top of this page and comes back here when done." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[admin] edit anyway failed to start", { videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "The edit could not be started. Please try again.") };
  }
}
