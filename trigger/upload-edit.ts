import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AbortTaskRunError, logger, schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { logAdminError } from "../lib/admin-errors";
import { runClaudeTask } from "../lib/claude";
import { readEnv } from "../lib/config";
import { cutOutSpeaker } from "../lib/cutout";
import { findFace, readFrames, trackSpeaker } from "../lib/face-find";
import { TRACK_FPS } from "../lib/speaker-track";
import { editJobSchema, probeDurationS, runEditJob, runFfmpeg, SELF_CHECK_H, SELF_CHECK_W, type EditJob } from "../lib/edit-flow";
import { createEditFiles, createEditProgressWriter } from "../lib/edit-store";
import { PlainError } from "../lib/plain-error";
import { UPLOAD_EDIT } from "../lib/qa/config";
import type { RunTask } from "../lib/qa/script-pipeline";
import { createDirector } from "../lib/scene-director";
import { getSttProvider } from "../lib/stt";
import { convertArgs, isCancelled, UPLOAD_BRAND, uploadRawPath, type UploadMeta } from "../lib/uploads/meta";
import { displayTextOf, romanTranscript, stretchingDirector, UPLOAD_CONTEXT, uploadJob } from "../lib/uploads/script";
import { getUpload, saveUpload, sourceDownloadLink, uploadEditStore } from "../lib/uploads/store";
import { templateJob, uploadTemplatePlan, withPerson } from "../lib/uploads/template";
import { getCardSearch, loadCardPreview } from "../lib/stock-cards";

// Upload & Edit: the uploaded recording → a 1080x1920 copy → the words heard (in Roman letters) →
// the same editor client videos use. A change from the page (music, scenes, words) comes with its
// own job and goes straight to the editor.

const STORAGE = { timeoutMs: UPLOAD_EDIT.storage_timeout_s * 1000 };
const TOO_LONG = `Videos can be ${UPLOAD_EDIT.max_seconds / 60} minutes at most.`;
const TOO_BIG_FOR_PLAN = "The video is bigger than the storage plan allows (50 MB per file on the free plan). Upgrade Supabase and raise the upload limit, or use a shorter video.";

const ask: RunTask = (task, context) => runClaudeTask(task, context);

const WAS_CANCELLED = "This edit was cancelled.";

/** Downloads, converts, uploads the working copy and writes down what was said. */
async function prepare(meta: UploadMeta): Promise<UploadMeta> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "upload-"));
  try {
    const source = path.join(dir, "source");
    const response = await fetch(await sourceDownloadLink(meta.source_path), { signal: AbortSignal.timeout(STORAGE.timeoutMs) });
    if (!response.ok || !response.body) throw new PlainError("The uploaded file could not be loaded from storage.");
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), createWriteStream(source));

    const seconds = await probeDurationS(source).catch(() => {
      throw new PlainError("This file could not be read as a video.");
    });
    if (seconds > UPLOAD_EDIT.max_seconds + UPLOAD_EDIT.slack_s) throw new PlainError(TOO_LONG);

    const raw = path.join(dir, "raw.mp4");
    await runFfmpeg(convertArgs(source, raw), { timeoutS: UPLOAD_EDIT.convert_timeout_s });
    if ((await stat(raw)).size === 0) throw new Error("the converted video is empty");
    try {
      await createEditFiles(undefined, STORAGE).upload(uploadRawPath(meta.id), new Uint8Array(await readFile(raw)), "video/mp4");
    } catch (error) {
      if (/maximum allowed size|too large|413/i.test(error instanceof Error ? error.message : "")) throw new PlainError(TOO_BIG_FOR_PLAN, { cause: error });
      throw error;
    }

    const heard = await getSttProvider().transcribe({ audioPath: raw });
    const transcript = await romanTranscript(heard, ask);
    const next: UploadMeta = { ...meta, raw_path: uploadRawPath(meta.id), transcript, display_text: displayTextOf(transcript) };
    // Cancelled (or deleted, or started again) while this was running: write nothing.
    const now = await getUpload(meta.id);
    if (now?.status !== "preparing" || now.run !== meta.run) throw new AbortTaskRunError(WAS_CANCELLED);
    await saveUpload(next);
    return next;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const uploadEditTask = schemaTask({
  id: "upload-edit",
  schema: z.object({ id: z.string().uuid(), job: editJobSchema.optional() }),
  machine: "large-1x",
  maxDuration: UPLOAD_EDIT.task_max_duration_s,
  retry: { maxAttempts: 1 },
  run: async ({ id, job }, { ctx }) => {
    let meta = await getUpload(id);
    if (!meta) throw new AbortTaskRunError("This upload was deleted.");
    // A first edit starts only from "queued": a cancelled one stays cancelled.
    if (!job && meta.status !== "queued") throw new AbortTaskRunError(WAS_CANCELLED);
    const failed = async (message: string) => {
      const now = await getUpload(id);
      if (now && !isCancelled(now)) await saveUpload({ ...now, status: now.final_path ? "ready" : "failed", error: message, run: null, claimed_at: null });
    };
    const director = stretchingDirector(createDirector(async () => UPLOAD_CONTEXT, ask));
    try {
      let work: EditJob | undefined = job;
      if (!work) {
        // The run id is kept so Cancel can stop this run.
        meta = { ...meta, status: "preparing", run: ctx.run.id, claimed_at: new Date().toISOString(), error: null };
        await saveUpload(meta);
        if (!meta.raw_path || !meta.transcript || !meta.display_text) meta = await prepare(meta);
        work = uploadJob(meta, readEnv("CAPTION_RENDERER") === "remotion" ? "remotion" : "ass");
        // The team chose a template (11 Dec 2026): the AI splits the words into parts and picks the
        // clips, then the template draws the video (like a client's template video).
        const template = meta.template;
        if (template) {
          // Still "preparing" (the edit claims the upload itself when it starts).
          const plan = await uploadTemplatePlan(meta, template, {
            director,
            search: getCardSearch(),
            loadPreview: loadCardPreview,
          });
          logger.log("Template plan ready", {
            id,
            template,
            parts: plan.parts.length,
            clips: plan.parts.filter((p) => p.media).length,
          });
          work = templateJob(work, plan);
        }
      }
      work = withPerson(work, meta);
      const outcome = await runEditJob(work, {
        store: uploadEditStore(),
        files: createEditFiles(undefined, STORAGE),
        ffmpeg: runFfmpeg,
        runToken: ctx.run.id,
        // Where the face is, for the template's face shapes (free, on this machine).
        findFace: (file, seconds, workDir) => findFace(file, seconds, { ffmpeg: runFfmpeg, workDir }),
        trackSpeaker: (file, workDir) => trackSpeaker(file, { ffmpeg: runFfmpeg, workDir }),
        smallFrames: async (file, workDir, name) =>
          (await readFrames(file, { ffmpeg: runFfmpeg, workDir }, { fps: TRACK_FPS, width: SELF_CHECK_W, height: SELF_CHECK_H, name })).frames,
        // Studio Pop only (the editor asks for it there): the speaker cut out of the room with MODNet
        // on this machine (lib/cutout.ts, free). A failure keeps the room; the edit goes on.
        cutout: async (file, _seconds, workDir, onProgress) => {
          const started = Date.now();
          const person = await cutOutSpeaker(file, workDir, onProgress ? { onProgress } : {});
          logger.log("Speaker cut out", { id, seconds: Math.round((Date.now() - started) / 1000) });
          return person;
        },
        progress: createEditProgressWriter(UPLOAD_BRAND, id),
        director,
        // New pictures for the parts a re-edit asks for ("Pick new B-roll", Cards box "New pictures").
        stock: { search: getCardSearch(), loadPreview: loadCardPreview },
      });
      logger.log("Upload edit finished", { id, status: outcome.status });
      return outcome;
    } catch (error) {
      logAdminError("[upload-edit] failed", { id }, error);
      await failed(error instanceof PlainError ? error.message : "The edit failed for an unexpected reason. Press Try again.");
      if (error instanceof PlainError) throw new AbortTaskRunError(error.message);
      throw error;
    }
  },
});
