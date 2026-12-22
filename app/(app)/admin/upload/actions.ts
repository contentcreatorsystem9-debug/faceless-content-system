"use server";

import { randomUUID } from "node:crypto";
import { tasks } from "@trigger.dev/sdk";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminError, plainAdminMessage } from "@/lib/admin-errors";
import { requireAdmin } from "@/lib/auth";
import { runClaudeTask } from "@/lib/claude";
import type { EditJob } from "@/lib/edit-flow";
import { trackLabel } from "@/lib/music-store";
import { PlainError, type ActionState } from "@/lib/plain-error";
import { UPLOAD_EDIT } from "@/lib/qa/config";
import { editJobFor } from "@/lib/qa/edit-job";
import { proposeRevision, startRevision, LOOK_APPLIED } from "@/lib/qa/revision";
import { proposalState } from "@/lib/qa/revision-answer";
import { previewFromForm, startFromForm, type RevisionState } from "@/lib/qa/revision-form";
import { backgroundPhotoExists, backgroundPhotoUploadLink, BACKGROUND_PHOTO_ERRORS } from "@/lib/background-photo";
import { BAD_BACKGROUND, backgroundFromForm, type PhotoLinkResult } from "@/lib/studio-background";
import { BAD_COLOUR, isStudioTemplate, normaliseHex, TEMPLATE_IDS, type TemplateId } from "@/lib/templates";
import { extensionOf, isBusy, UPLOAD_EXTENSIONS, type UploadMeta } from "@/lib/uploads/meta";
import { correctedPlan, correctedTemplatePlan, ctaOf, hookOf } from "@/lib/uploads/script";
import { getUpload, removeUpload, saveUpload, sourceExists, sourceUploadLink, uploadContext, uploadRevisionStore } from "@/lib/uploads/store";
import type { uploadEditTask } from "@/trigger/upload-edit";
import { brollAppliedMessage, cardsAppliedMessage, NEW_BROLL_STARTED } from "@/lib/card-fix";

// Admin → Upload & Edit. Admin FIRST in every action, then the input is checked.

const PATH = "/admin/upload";
const uuid = z.string().uuid();
const NOT_FOUND = "This video is not here any more. Reload the page.";
const NO_WORKER = "The edit could not be started. Check that background jobs are running, then press Try again.";

/** The look chosen with the upload (11 Dec 2026): a template or "none" (the old style), and the name on its end card. */
const look = {
  template: z.enum([...TEMPLATE_IDS, "none"]).default("none"),
  personName: z.string().trim().max(80, "The name can be 80 letters at most.").default(""),
  personRole: z.string().trim().max(60, "The role can be 60 letters at most.").default(""),
  // "" = the template's own colours; else a colour code (owner, 11 Dec 2026).
  colour: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || normaliseHex(v) !== null, BAD_COLOUR),
  // Studio Pop only (16 Dec 2026): "" = the template's own, else the background as JSON.
  background: z
    .string()
    .max(2000)
    .default("")
    .refine((v) => backgroundFromForm(v, UPLOAD_PHOTO_FOLDER) !== "bad", BAD_BACKGROUND),
};
/** Upload & Edit background photos have no brand: they sit in backgrounds/uploads/. */
const UPLOAD_PHOTO_FOLDER = "uploads";
const backgroundOf = (input: { template: string; background: string }) => {
  if (input.template === "none" || !isStudioTemplate(input.template as TemplateId)) return null;
  const value = backgroundFromForm(input.background, UPLOAD_PHOTO_FOLDER);
  return value === "bad" ? null : value;
};
/** A chosen photo must really be in storage. */
async function photoProblem(input: { template: string; background: string }): Promise<string | null> {
  const background = backgroundOf(input);
  return background?.kind === "photo" && !(await backgroundPhotoExists(background.photo!)) ? BACKGROUND_PHOTO_ERRORS.missing : null;
}

/** Upload & Edit → Studio Pop → "Your photo": an upload link for the background photo. */
export async function uploadBackgroundPhotoLinkAction(input: { type: string; size: number }): Promise<PhotoLinkResult> {
  await requireAdmin();
  return backgroundPhotoUploadLink(UPLOAD_PHOTO_FOLDER, String(input?.type ?? ""), Number(input?.size));
}
const lookFields = (input: { template: string; personName: string; personRole: string; colour: string; background: string }) => ({
  template: input.template === "none" ? null : (input.template as UploadMeta["template"]),
  person_name: input.personName || null,
  person_role: input.personRole || null,
  colour: input.template === "none" ? null : normaliseHex(input.colour),
  background: backgroundOf(input),
});

const newUpload = z.object({
  title: z.string().trim().min(1, "Write a title first.").max(120),
  fileName: z.string().min(1).max(300),
  size: z.number().int().positive().max(UPLOAD_EDIT.max_bytes, "This file is over 1 GB. Export a smaller copy."),
  ...look,
});

async function start(id: string, job?: EditJob): Promise<void> {
  await tasks.trigger<typeof uploadEditTask>("upload-edit", { id, ...(job ? { job } : {}) }, { idempotencyKey: `upload-${id}-${Date.now()}` });
}

/** Step 1: the record and a link the browser sends the file to. */
export async function createUploadAction(input: {
  title: string;
  fileName: string;
  size: number;
  template?: string;
  personName?: string;
  personRole?: string;
  colour?: string;
  background?: string;
}): Promise<{ ok: true; id: string; url: string } | { ok: false; message: string }> {
  await requireAdmin();
  const parsed = newUpload.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the form." };
  const missingPhoto = await photoProblem(parsed.data);
  if (missingPhoto) return { ok: false, message: missingPhoto };
  const extension = extensionOf(parsed.data.fileName);
  if (!extension) return { ok: false, message: `Choose a video file (${UPLOAD_EXTENSIONS.join(", ")}).` };
  try {
    const id = randomUUID();
    const link = await sourceUploadLink(id, extension);
    await saveUpload({
      version: 1, id, title: parsed.data.title, created_at: new Date().toISOString(), status: "uploading",
      source_path: link.path, raw_path: null, final_path: null, transcript: null, display_text: null, edit_manifest: null, error: null, run: null, claimed_at: null,
      ...lookFields(parsed.data),
    });
    return { ok: true, id, url: link.url };
  } catch (error) {
    logAdminError("[upload] could not prepare an upload", {}, error);
    return { ok: false, message: "The upload could not be prepared. Please try again." };
  }
}

async function queue(id: string): Promise<ActionState> {
  const meta = await getUpload(id);
  if (!meta) return { status: "error", message: NOT_FOUND };
  if (isBusy(meta)) return { status: "error", message: "This video is already being edited." };
  if (!meta.raw_path && !(await sourceExists(meta))) return { status: "error", message: "The file did not arrive. Delete this one and upload it again." };
  await saveUpload({ ...meta, status: "queued", error: null, run: null, claimed_at: null });
  try {
    await start(id);
  } catch (error) {
    logAdminError("[upload] could not start the edit", { id }, error);
    await saveUpload({ ...meta, status: "failed", error: NO_WORKER });
    return { status: "error", message: NO_WORKER };
  }
  revalidatePath(PATH);
  return { status: "ok", message: "Upload received. It is being edited; the percent shows at the top." };
}

/** Step 2, after the browser finished sending the file. */
export async function startUploadAction(id: string): Promise<ActionState> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return { status: "error", message: NOT_FOUND };
  return queue(id);
}

export async function retryUploadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: NOT_FOUND };
  return queue(id.data);
}

export async function deleteUploadAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: NOT_FOUND };
  try {
    const meta = await getUpload(id.data);
    if (meta && isBusy(meta)) return { status: "error", message: "It is being edited now. Delete it when it is done." };
    await removeUpload(id.data);
    revalidatePath(PATH);
    return { status: "ok", message: "Deleted." };
  } catch (error) {
    logAdminError("[upload] delete failed", { id: id.data }, error);
    return { status: "error", message: "It could not be deleted. Please try again." };
  }
}

/** A finished (or failed) upload made again on another look: a template, or the old style. The words heard are kept. */
export async function changeUploadLookAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const chosen = z.object(look).safeParse({
    template: formData.get("template") ?? undefined,
    personName: formData.get("personName") ?? undefined,
    personRole: formData.get("personRole") ?? undefined,
    colour: formData.get("colour") ?? undefined,
    background: formData.get("background") ?? undefined,
  });
  if (!id.success) return { status: "error", message: NOT_FOUND };
  if (!chosen.success)
    return {
      status: "error",
      message: chosen.error.issues[0]?.message ?? "Please check the form.",
    };
  const missingPhoto = await photoProblem(chosen.data);
  if (missingPhoto) return { status: "error", message: missingPhoto };
  const meta = await getUpload(id.data);
  if (!meta) return { status: "error", message: NOT_FOUND };
  if (isBusy(meta) || meta.status === "queued") return { status: "error", message: "This video is already being edited." };
  // The plan is made again for the new look (the music is chosen again too). The old video stays
  // until the new one is done.
  await saveUpload({ ...meta, ...lookFields(chosen.data) });
  const result = await queue(id.data);
  return result.status === "ok"
    ? {
        status: "ok",
        message: "The video is being made again in the new look. The percent shows at the top.",
      }
    : result;
}

/** The team corrected the heard words: the captions are made again with them, same scenes. */
export async function saveWordsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const words = z.string().trim().min(1).max(5000).safeParse(formData.get("words"));
  if (!id.success || !words.success) return { status: "error", message: "The words cannot be empty." };
  try {
    const meta = await getUpload(id.data);
    if (!meta || meta.status !== "ready") return { status: "error", message: NOT_FOUND };
    const text = words.data.replace(/\s+/g, " ");
    if (text === meta.display_text) return { status: "error", message: "Nothing was changed in the words." };
    const next: UploadMeta = { ...meta, display_text: text, status: "queued", error: null };
    const base = editJobFor(uploadContext(meta));
    const job: EditJob = {
      ...base,
      displayText: text,
      hook: hookOf(text),
      cta: ctaOf(text),
      sceneRenderer: "remotion",
      plainScreen: true,
      ...(base.savedPlan ? { savedPlan: correctedPlan(base.savedPlan, meta.display_text ?? "", text) } : {}),
      ...(base.templatePlan ? { templatePlan: correctedTemplatePlan(base.templatePlan, meta.display_text ?? "", text) } : {}),
      revision: (base.revision ?? 0) + 1,
      revisions: [...(base.revisions ?? []), { comment: "Caption words corrected", summary: "", by: admin.email, at: new Date().toISOString() }].slice(-10),
    };
    await saveUpload(next);
    try {
      await start(id.data, job);
    } catch (error) {
      await saveUpload(meta);
      throw new PlainError(NO_WORKER, { cause: error });
    }
    revalidatePath(PATH);
    return { status: "ok", message: "Saved. The video is being made again with your words." };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[upload] words could not be saved", { id: id.data }, error);
    return { status: "error", message: plainAdminMessage(error, "The words could not be saved. Please try again.") };
  }
}

export async function previewUploadRevisionAction(_prev: RevisionState, formData: FormData): Promise<RevisionState> {
  await requireAdmin();
  const input = previewFromForm(formData);
  if (!input) return { status: "error", message: "Please check the form." };
  try {
    const proposal = await proposeRevision(input, { store: uploadRevisionStore(), run: (task, ctx) => runClaudeTask(task, ctx) });
    return proposalState(proposal, input.comment);
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[upload] re-edit preview failed", { id: input.videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "The comment could not be read. Please try again.") };
  }
}

export async function startUploadRevisionAction(_prev: RevisionState, formData: FormData): Promise<RevisionState> {
  const admin = await requireAdmin();
  const input = startFromForm(formData);
  if (!input) return { status: "error", message: "Please press “See what will change” again." };
  try {
    await startRevision(
      { ...input, admin: admin.email },
      { store: uploadRevisionStore(), start: (job) => start(input.videoId, { ...job, plainScreen: true }) },
    );
    revalidatePath(PATH);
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
          ? `Music applied (${applied}). Only the sound is being changed, so it takes a minute or two.`
          : "Re-edit started. It shows with its percent at the top of this page.",
    };
  } catch (error) {
    if (!(error instanceof PlainError)) logAdminError("[upload] re-edit failed to start", { id: input.videoId }, error);
    return { status: "error", message: plainAdminMessage(error, "The re-edit could not be started. Please try again.") };
  }
}
