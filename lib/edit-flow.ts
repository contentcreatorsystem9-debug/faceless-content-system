import { fillsScreen } from "@/lib/picture-shows";
import "server-only";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { logAdminError } from "@/lib/admin-errors";
import { scriptOutput } from "@/lib/ai-schemas";
import { getBrollProvider, planBroll, type BrollProvider, type Orientation, type StockCard } from "@/lib/broll";
import { renewBroll, withoutRenew } from "@/lib/broll-renew";
import { CAPTION_STYLES, CAPTION_STYLE_NAMES, alignWords, buildAss, groupPages } from "@/lib/captions";
import { ffprobeBin, ffmpegBin, parseProbe, probeArgs } from "@/lib/clip-checks/media";
import { buildEditArgs, buildRemixArgs, buildLoudnessMeasureArgs, endHoldFor, notYetApplied, type BrollCut, type EditExtras } from "@/lib/edit";
import { parseLoudnormJson, type MusicLibrary } from "@/lib/music";
import { pickMusicBed } from "@/lib/music-store";
import { PlainError } from "@/lib/plain-error";
import { parseSilenceRanges } from "@/lib/qa/audio-checks";
import { AUDIO_QA, CUTOUT, EDIT, MUSIC, SCENES } from "@/lib/qa/config";
import { editManifestSchema, type EditManifest } from "@/lib/qa/edit-manifest";
import { buildGraphicsLayerProps, GRAPHICS_LAYER, type GraphicsLayerProps } from "@/lib/graphics-layer";
import { getSttProvider, transcriptSchema, type SttProvider, type Transcript } from "@/lib/stt";
import { timeBeats } from "@/lib/scene-timing";
import type { ClaudeImage } from "@/lib/claude";
import type { Director } from "@/lib/scene-director";
import { buildSfxArgs, sfxCues, type SfxCue } from "@/lib/sfx";
import { studioEndCardCues, studioSfxCues } from "@/lib/studio-sounds";
import { ctaButtons } from "@/lib/cta-buttons";
import { SCENES_RENDER_END, SCENES_SEARCH_END, STAGE_START } from "@/lib/edit-progress";
import { scenePlanSchema, type ScenePlan } from "@/lib/scene-revision";
import type { ScenesMedia, StudioStill } from "@/lib/scenes-render";
import { BROLL_SCENES, planScenes, progressIn, STYLE_KIT_NAMES, type Beat, type SceneType } from "@/lib/style-kits";
import type { StyleTemplateProps } from "@/remotion/StyleTemplate";
import type { StudioReelProps } from "@/remotion/studio/StudioReel";
import type { TemplateReelProps } from "@/remotion/templates/TemplateReel";
import type { CardDownload, CardSearch } from "@/lib/stock-cards";
import { followAt, templatePartsFor, templatePlanSchema, type TemplatePlan } from "@/lib/template-edit";
import { clipLook, goodPictures } from "@/lib/dark-clip";
import { isStudioTemplate, planTemplateScenes, STILL_PAUSE_S, stillMomentS, VIDEO_TEMPLATES, type FaceFit } from "@/lib/templates";
import { applyStudioRules, studioInputsOf } from "@/lib/studio-director";
import { BLACK_VARIANT, layoutBlack } from "@/lib/black-layout";
import { layoutStudio, wordsIn } from "@/lib/studio-layout";
import { previewPathFor, savePreviews, studioPreviewPlan } from "@/lib/studio-preview";
import { bodyDrop, personMaskArgs, readMasks, type PersonMask } from "@/lib/person-mask";
import { paceOf, pickLooks, readLooks } from "@/lib/studio-looks";
import { alphaPersonArgs, flattenTransparentArgs, isWebmBytes, probeAlpha } from "@/lib/transparent-video";
import { DEFAULT_BACKGROUND, type StudioBackground } from "@/lib/studio-background";
import { EMPTY_FLAT, EMPTY_FLAT_BLACK, EMPTY_MAX_S, emptyStretch, mainSpeaker, speakerParts, speakerStill, TRACK_FPS, type SpeakerTrack } from "@/lib/speaker-track";

/** The tiny frames Studio Pop's safety net compares (two a second). */
export const SELF_CHECK_W = 54;
export const SELF_CHECK_H = 96;

// The edit job (Phase 4, docs/EDITOR-NOTES.md): raw HeyGen MP4 → finished
// 1080x1920 reel with word-by-word captions, b-roll, music, the AI label
// (and the trial watermark), normalised to -14 LUFS. Run by trigger/edit-video.ts.
//
//  1. Check the video row: a post render, status rendered / audio_qa / editing
//     (a retry), and the raw path in the payload is the row's own raw_path.
//  2. Claim the edit for this run (rpc start_edit, p4-b1: another run is
//     refused while the claim is fresh). Status → editing (video and post).
//  3. Download the raw MP4 from the PRIVATE videos bucket into a fresh temp folder.
//  4. Transcript: from the payload, else the one saved on the row (Gate 3
//     will save it in Phase 5), else speech-to-text (MOCK in this phase),
//     which is then saved to videos.transcript.
//  5. Captions (.ass) from display_text + transcript (lib/captions.ts).
//  6. p4-b2: the video's length (ffprobe); b-roll plan (lib/broll.ts) + one
//     clip per cut from the b-roll provider (MOCK_PEXELS); a music bed
//     (lib/music.ts); loudness pass 1 (ffmpeg, measure only).
//  7. ffmpeg with the args from lib/edit.ts (execFile, no shell, time limit).
//     AI label when the payload OR the row says so (default on); watermark when
//     the payload OR videos.watermark says trial; +faststart always.
//  8. Upload to this run's own final/<brand>/<video>/runs/<run>.mp4 (p4-b3, QA SF1);
//     only then does finishEdit point videos.final_path at it; status → final_qa (Gate 4 is next),
//     but only if every requested extra is in the real ffmpeg argv; otherwise
//     team_review with a plain reason (p4-b1 publish guard: e.g. "AI label not added yet.").
//  On any failure: a plain error on the row, status team_review (video and
//  post), no final file left in storage, the temp folder always deleted.
//  All saves are only for the run that owns the claim (p4-b1).
//  Store, storage, ffmpeg and speech-to-text are injected; tests use fakes.

export const editJobSchema = z.object({
  videoId: z.string().uuid(),
  /** raw/<brand uuid>/<video uuid>.mp4, as saved by lib/render.ts (checked against the row too). */
  rawPath: z.string().max(200).regex(/^raw\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.mp4$/i),
  transcript: transcriptSchema.optional(),
  displayText: z.string().trim().min(1).max(5000),
  /** Used by part B (b-roll moments); carried now so the payload does not change. */
  editPlan: scriptOutput.shape.edit_plan,
  brandColour: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional(),
  captionStyle: z.enum(CAPTION_STYLE_NAMES).default("big_words"),
  /**
   * "remotion" = the animated captions layer (docs/REMOTION-PLAN.md), with the .ass captions as the
   * fallback if it fails; "ass" = today's captions only.
   */
  captionRenderer: z.enum(["ass", "remotion"]).default("ass"),
  /**
   * "remotion" = a scenes video (VIDEO_SCENES=remotion): the script's beats become scenes from the
   * brand's style kit, Remotion draws the whole picture, FFmpeg adds the sound and labels. Any
   * failure, or a script without usable beats, falls back to the plain edit. "none" = plain edit.
   */
  sceneRenderer: z.enum(["none", "remotion"]).default("none"),
  /** The brand's style kit (lib/style-kits.ts kitNameForBrand). */
  styleKit: z.enum(STYLE_KIT_NAMES).default("energetic"),
  /** On-screen brand words for scenes: name (lower-third, end card), the top tag, the role line. */
  scenesBrand: z
    .object({ name: z.string().trim().min(1).max(80), tag: z.string().trim().min(1).max(40), role_label: z.string().trim().max(60) })
    .optional(),
  /** videos.ai_label (on by default). The label is drawn if this OR the row says so. */
  aiLabel: z.boolean().default(true),
  /**
   * Trial videos only. Where "trial" comes from: the video row's `watermark`
   * column (initial schema), set to true when a trial preview's video row is
   * made (PRODUCT.md: the free trial's one preview is watermarked; Phase 7
   * sets it from profiles.plan_status = 'trial'). The editor draws the
   * watermark if this OR videos.watermark is true, so a payload can never remove it.
   */
  watermark: z.boolean().default(false),
  /** posts.format: b-roll coverage limit (talking ≤ 25%, story ≤ 60%). */
  format: z.enum(["talking", "story"]).default("talking"),
  /** scripts.hook and scripts.cta: the face stays on screen while they are said. */
  hook: z.string().trim().min(1).max(1000),
  cta: z.string().trim().min(1).max(1000),
  /** scripts.broll_keywords: extra cuts when fewer than 2 edit_plan moments fit. */
  brollKeywords: z.array(z.string().min(1)).max(10).default([]),
  /** A music track from Storage assets/music/ (the team's choice, or the one used last time). */
  musicName: z.string().max(200).nullable().optional(),
  /** The team's music volume (lib/music-levels.ts). */
  musicGainDb: z.number().min(-33).max(0).optional(),
  /**
   * A music / volume change only: keep the picture of the finished video `fromPath` (built as
   * `manifest`) and mix the sound again. No transcript, stock search or scene drawing.
   */
  audioOnly: z.object({ fromPath: z.string().min(1).max(400), manifest: editManifestSchema }).optional(),
  /** An uploaded recording (Upload & Edit): no brand tag or name on screen. */
  plainScreen: z.boolean().default(false),
  /**
   * Draw the video on the client's template with these parts and chosen clips (the B-roll pick,
   * lib/broll-review.ts). Wins over the style-kit scenes; any failure → the plain edit.
   */
  templatePlan: templatePlanSchema.nullable().optional(),
  /** The scene plan to draw again (a re-edit or a Gate rebuild): no director, same clips where possible. */
  savedPlan: scenePlanSchema.nullable().optional(),
  /** Team re-edits so far and what they asked (kept in the manifest). */
  revision: z.number().int().min(0).default(0),
  revisions: z.array(z.object({ comment: z.string(), summary: z.string(), by: z.string(), at: z.string() })).default([]),
  /** p5-b2: b-roll clip ids Gate 5 rejected (stray text/logo): never picked again for this video. */
  avoidBrollClips: z.array(z.string().min(1).max(200)).max(20).default([]),
});
export type EditJob = z.input<typeof editJobSchema>;

export type EditVideoRow = {
  id: string;
  brand_id: string;
  kind: "post" | "likeness_test";
  status: string;
  raw_path: string | null;
  final_path: string | null;
  transcript: unknown;
  error: string | null;
  ai_label: boolean;
  watermark: boolean;
};

/** Video statuses an edit may start from ('editing' = a retry of a crashed run). */
export const EDITABLE_STATUSES = ["rendered", "audio_qa", "editing"] as const;

export interface EditStore {
  getVideo(id: string): Promise<EditVideoRow | null>;
  /**
   * p4-b1 (QA SF2), rpc start_edit: status → editing and the claim → `run`, only for a post
   * render with a raw_path that is rendered/audio_qa, or editing by the SAME run (a retry), or
   * editing under a claim older than EDIT.claim_stale_s. False = refused (another run edits it).
   */
  startEdit(id: string, run: string): Promise<boolean>;
  /** p5-a: saves only while the row is still 'editing' and claimed by `run`. False = another run owns it now. */
  saveTranscript(id: string, run: string, transcript: Transcript): Promise<boolean>;
  /** Saves only while the row is still 'editing' and claimed by `run`. False = another run owns it now. */
  finishEdit(
    id: string,
    run: string,
    /** p5-a2: edit_manifest = what was built (Gate 4 checks it); only with a final file. */
    patch: { status: "final_qa" | "team_review"; final_path: string | null; error: string | null; edit_manifest?: EditManifest | null },
  ): Promise<boolean>;
  setPostStatusForVideo(id: string, status: "editing" | "final_qa" | "team_review", reason: string | null): Promise<void>;
  /**
   * Studio Pop (owner, 18 Dec 2026: "har bar kuch new"): the looks the brand's last videos were drawn
   * with, newest first (template_plan.studio.looks of their manifests; unreadable ones are skipped
   * later). Absent or failing = nothing to avoid.
   */
  recentStudioLooks?(videoId: string, brandId: string): Promise<unknown[]>;
}

/** The PRIVATE videos bucket. */
export interface EditFiles {
  download(path: string): Promise<Uint8Array>;
  /** Overwrites: a re-edit lands on the same path. */
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(path: string): Promise<void>;
}

/** timeoutS: default EDIT.ffmpeg_timeout_s (the final encode). */
export type FfmpegRunner = (args: string[], options?: { timeoutS?: number }) => Promise<{ stderr: string }>;

export type EditDeps = {
  store: EditStore;
  files: EditFiles;
  ffmpeg: FfmpegRunner;
  /** Default: getSttProvider() (the mock unless MOCK_STT is exactly "false"). */
  stt?: SttProvider;
  /** Default: captionFontsDir(). */
  fontsDir?: string;
  /** Default: the system temp folder. */
  tmpRoot?: string;
  /** This run's claim token (the task passes ctx.run.id, the same on a retry). Default: a fresh UUID. */
  runToken?: string;
  /** Default: getBrollProvider() (the mock unless MOCK_PEXELS is exactly "false"). */
  broll?: BrollProvider;
  /** Default: pickMusicBed() (test tones, or the Storage set with MOCK_MUSIC=false). */
  music?: MusicLibrary;
  /** The raw video's length in seconds. Default: ffprobe. */
  probeDurationS?: (file: string) => Promise<number>;
  /** Renders the Remotion captions layer to outFile. Default: lib/graphics-render.ts (loaded only when asked for). */
  graphics?: (props: GraphicsLayerProps, outFile: string) => Promise<{ render_s: number; frames: number }>;
  /**
   * The AI director (lib/scene-director.ts): chooses the scenes and stock searches from the final
   * script and looks at stock pictures before they are used. Without it (or when it fails) the
   * beats of the script writer are used and the first results from Pexels are taken.
   */
  director?: Director;
  /** How far the edit is (percent, step name). Optional; it never affects the edit. */
  progress?: (percent: number, stage: string) => void;
  /**
   * The free stock search and its preview pictures (lib/stock-cards.ts), for a template video whose
   * plan asks for NEW pictures in some parts (renew_parts, lib/broll-renew.ts). The director checks
   * them. Without it (or without a director) the parts keep their pictures.
   */
  stock?: { search: CardSearch; loadPreview: (card: StockCard) => Promise<ClaudeImage> };
  /** Where the face is in the raw video (lib/face-find.ts), for the template's face shapes; null = not found. */
  findFace?: (file: string, durationS: number, workDir: string) => Promise<FaceFit | null>;
  /**
   * Studio Pop: the speaker's face twice a second over the whole video (lib/face-find.ts
   * trackSpeaker); parts without the speaker play the upload as it is. Null = not measured.
   */
  trackSpeaker?: (file: string, workDir: string) => Promise<SpeakerTrack | null>;
  /**
   * Studio Pop's safety net: a video as tiny RGB frames, two a second, `SELF_CHECK_W` x
   * `SELF_CHECK_H` (lib/face-find.ts readFrames). The drawn video is compared with the upload.
   */
  smallFrames?: (file: string, workDir: string, name: string) => Promise<Uint8Array[]>;
  /** Renders the scenes video (the whole picture) to input.outFile. Default: lib/scenes-render.ts (loaded only when asked for). */
  scenes?: (input: {
    props: StyleTemplateProps;
    media: ScenesMedia;
    fontsDir: string;
    workDir: string;
    outFile: string;
    /** 0 to 1 while the frames are drawn. */
    onProgress?: (fraction: number) => void;
  }) => Promise<{ render_s: number; frames: number }>;
  /** Renders a template video (remotion/templates/TemplateReel.tsx). Default: lib/scenes-render.ts renderTemplateVideo. */
  template?: (input: {
    props: TemplateReelProps;
    face: { file: string; duration_s: number };
    media: Record<string, { file: string; duration_s: number; still?: boolean }>;
    fontsDir: string;
    workDir: string;
    outFile: string;
    onProgress?: (fraction: number) => void;
  }) => Promise<{ render_s: number; frames: number }>;
  /** Renders a Studio Pop video (remotion/studio/StudioReel.tsx). Default: lib/scenes-render.ts renderStudioVideo. */
  studio?: (input: {
    props: StudioReelProps;
    face: { file: string; duration_s: number };
    person: { file: string } | null;
    media: Record<string, { file: string; duration_s: number; still?: boolean }>;
    fontsDir: string;
    workDir: string;
    outFile: string;
    onProgress?: (fraction: number) => void;
    /** QA preview pictures (lib/studio-preview.ts), drawn after the video; may be left out. */
    stills?: StudioStill[];
  }) => Promise<{ render_s: number; frames: number }>;
  /** True when a WebM carries an alpha channel. Default: lib/transparent-video.ts probeAlpha (ffprobe). */
  probeAlpha?: (file: string) => Promise<boolean>;
  /** Studio Pop: the speaker cut out of the background (a transparent video file), or null. Absent = no cut-out. */
  cutout?: (file: string, durationS: number, workDir: string, onProgress?: (fraction: number) => void) => Promise<string | null>;
  /** Downloads a clip or photo the admin chose. Default: lib/stock-cards.ts downloadCard. */
  cardDownload?: CardDownload;
};

export type EditOutcome =
  | { status: "edited"; finalPath: string; notApplied: string[] }
  | { status: "failed"; error: string }
  /** p4-b1 (QA SF3): edited, but a requested extra was not applied → team_review, never final_qa. */
  | { status: "needs_team"; finalPath: string; notApplied: string[]; reason: string }
  /** p4-b1: another run took over this video's edit; this run changed nothing it does not own. */
  | { status: "superseded" };

/** Plain errors saved on videos.error (admin wording; customers never see this column). */
export const EDIT_ERRORS = {
  ffmpeg: "The editor could not make this video (ffmpeg failed). The team will look at it.",
  download: "The raw video could not be loaded from storage.",
  upload: "The finished video could not be saved to storage.",
  fonts: "The caption fonts are missing from this build (assets/fonts).",
  generic: "The edit failed for an unexpected reason. The team will look at it.",
} as const;

export const TEAM_EDIT_REASON = "The edit failed. Open the video to see why.";

/**
 * p4-b1 (QA SF3), permanent publish guard: a requested extra that the editor did not apply
 * (notYetApplied) never lets a video reach final_qa. Team wording for posts.status_reason.
 */
export const EXTRAS_TEAM_REASON = "The edit is missing something it needs (for example the AI label). Open the video to see what.";

/**
 * p4-b3 (QA SF2): b-roll was asked for (edit_plan moments or broll_keywords) but none ended up
 * in the video. The edit is kept for the team (team_review), never final_qa. Team wording, saved
 * on videos.error and posts.status_reason.
 */
export const BROLL_TEAM_REASONS = {
  hook_cta_not_found: "B-roll couldn't be placed: hook/CTA not found in the transcript.",
  none_fit: "B-roll couldn't be placed: none of the planned moments fit between the hook and the CTA.",
  no_clips: "No B-roll clips found.",
} as const;

/** One plain sentence per missing extra, saved on videos.error (admin wording). */
const MISSING_EXTRA: Record<string, string> = {
  ai_label: "AI label not added yet.",
  watermark: "Trial watermark not added yet.",
  broll: "B-roll not added yet.",
  music: "Music not added yet.",
  faststart: "Fast start not set yet.",
  loudness: "Loudness not set yet.",
  graphics_layer: "Animated captions not added yet.",
  scenes_video: "Scenes video not added yet.",
};

export function missingExtrasMessage(names: string[]): string {
  return names.map((n) => MISSING_EXTRA[n] ?? `${n} not added yet.`).join(" ");
}

/** Claim tokens become a path segment: Trigger.dev run ids (run_…) and UUIDs fit. */
const RUN_TOKEN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * p4-b3 (QA SF1): every run uploads to its OWN object, final/<brand>/<video>/runs/<run>.mp4.
 * A retry of the same run (same run id) overwrites it; another run can never write to,
 * overwrite or delete it. videos.final_path points at it only after finishEdit (the
 * claim re-check, one conditional UPDATE) succeeded, so the row never points at a file
 * from a run that lost the claim. No copy/promote step: Storage has no atomic
 * "copy if I still own the claim", so a copy would reopen the race.
 */
export function finalPathFor(brandId: string, videoId: string, run: string): string {
  if (!RUN_TOKEN.test(run)) throw new Error("The edit run id must be letters, digits, _ or -.");
  return `final/${brandId}/${videoId}/runs/${run}.mp4`;
}

/**
 * assets/fonts next to the app. Locally and in `trigger dev` process.cwd() is
 * the project folder; in a deployed Trigger.dev task it is the build folder,
 * where the additionalFiles extension copies assets/fonts (trigger.config.ts;
 * docs: "use path.join(process.cwd(), ...)"). Check on the first deploy.
 */
export function captionFontsDir(): string {
  return path.join(process.cwd(), "assets", "fonts");
}

/** Runs ffmpeg (FFMPEG_PATH, as the clip checks do) without a shell, with a time limit. */
export const runFfmpeg: FfmpegRunner = (args, options) =>
  new Promise((resolve, reject) => {
    execFile(
      ffmpegBin(),
      args,
      {
        encoding: "utf8",
        timeout: (options?.timeoutS ?? EDIT.ffmpeg_timeout_s) * 1000,
        killSignal: "SIGKILL",
        maxBuffer: 32 * 1024 * 1024,
        shell: false,
      },
      (error, _stdout, stderr) => {
        if (error) reject(new Error(`ffmpeg failed: ${stderr.slice(-800)}`, { cause: error }));
        else resolve({ stderr });
      },
    );
  });

/** The video's length in seconds (ffprobe, FFPROBE_PATH, no shell, time limit). */
export const probeDurationS = (file: string): Promise<number> =>
  new Promise((resolve, reject) => {
    execFile(
      ffprobeBin(),
      probeArgs(file),
      { encoding: "utf8", timeout: EDIT.probe_timeout_s * 1000, killSignal: "SIGKILL", maxBuffer: 8 * 1024 * 1024, shell: false },
      (error, stdout, stderr) => {
        if (error) return reject(new Error(`ffprobe failed: ${stderr.slice(-400)}`, { cause: error }));
        const { durationS } = parseProbe(stdout);
        if (!(durationS > 0)) return reject(new Error("ffprobe found no length"));
        resolve(durationS);
      },
    );
  });

const refuse = (why: string) => new PlainError(`This video can't be edited: ${why}.`);

type Stage = "download" | "transcript" | "fonts" | "probe" | "director" | "scenes" | "broll" | "music" | "loudness" | "graphics" | "ffmpeg" | "upload";

/** The hook word shown in the highlight colour: the first emphasis word in the hook, else its longest word. */
export function headlineKey(hook: string, emphasis: string[]): string {
  const clean = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const words = hook.split(/\s+/).map(clean).filter(Boolean);
  const hit = emphasis.map(clean).find((w) => words.includes(w));
  return hit ?? [...words].sort((a, b) => b.length - a.length)[0] ?? "";
}

/** Rejects when `work` takes longer than `ms` (the render keeps running in the background and its temp folder is removed). */
function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function plainMessage(error: unknown, stage: Stage): string {
  if (error instanceof PlainError) return error.message;
  if (stage === "download") return EDIT_ERRORS.download;
  if (stage === "probe" || stage === "loudness" || stage === "ffmpeg") return EDIT_ERRORS.ffmpeg;
  if (stage === "upload") return EDIT_ERRORS.upload;
  return EDIT_ERRORS.generic;
}

export async function runEditJob(input: EditJob, deps: EditDeps): Promise<EditOutcome> {
  const job = editJobSchema.parse(input);
  const video = await deps.store.getVideo(job.videoId);
  if (!video) throw refuse("we can't find it");
  if (video.kind !== "post") throw refuse("it is a likeness test");
  if (!video.raw_path || video.raw_path !== job.rawPath) throw refuse("the raw file does not match this video");
  if (!(EDITABLE_STATUSES as readonly string[]).includes(video.status)) throw refuse(`it is ${video.status}`);
  const run = deps.runToken ?? randomUUID();
  if (!RUN_TOKEN.test(run)) throw refuse("the edit run id is not valid");
  if (!(await deps.store.startEdit(video.id, run))) throw refuse("it is not waiting for an edit (or another edit is running)");
  await deps.store.setPostStatusForVideo(video.id, "editing", null);

  const finalPath = finalPathFor(video.brand_id, video.id, run);
  /** Only ever our own run-scoped object (never another run's file). */
  const removeOurFile = () =>
    deps.files.remove(finalPath).catch((e) => logAdminError("[edit] cleanup failed", { videoId: video.id }, e));
  const workDir = await mkdtemp(path.join(deps.tmpRoot ?? os.tmpdir(), "edit-"));
  let stage: Stage = "download";
  // How long each step took, logged once per edit (where the minutes go).
  const startedAt = Date.now();
  let stageAt = startedAt;
  const took: string[] = [];
  const enter = (next: Stage) => {
    took.push(`${stage}=${Math.round((Date.now() - stageAt) / 100) / 10}s`);
    stage = next;
    stageAt = Date.now();
    deps.progress?.(STAGE_START[next] ?? 0, next);
  };
  deps.progress?.(STAGE_START.download!, "download");
  let uploadStarted = false;
  const brollCleanups: (() => Promise<void>)[] = [];
  /** This run lost the claim: it changes nothing it does not own; its own upload (if any) goes. */
  const superseded = async (): Promise<EditOutcome> => {
    console.warn(`[edit] superseded video=${video.id} stage=${stage}`);
    // p5-a (QA SF1): never after a promotion: the row then points at our file.
    if (uploadStarted && !promoted) await removeOurFile();
    return { status: "superseded" };
  };
  /**
   * p5-a (QA SF1): finishEdit succeeded, so videos.final_path points at our run's file. From
   * here on nothing may remove it or report "superseded"/"failed": a failing post update is
   * logged (the video row is already right) and the outcome stands.
   */
  let promoted = false;
  const afterPromotion = async (
    status: "final_qa" | "team_review",
    reason: string | null,
    outcome: EditOutcome,
  ): Promise<EditOutcome> => {
    try {
      await deps.store.setPostStatusForVideo(video.id, status, reason);
    } catch (error) {
      logAdminError("[edit] the edit finished but the post status was not saved", { videoId: video.id, status }, error);
    }
    return outcome;
  };
  try {
    const rawFile = path.join(workDir, "raw.mp4");
    // Studio Pop part 3: a transparent HeyGen render (WebM with alpha). Everything below works on a
    // plain MP4 of the speaker on a studio colour; the alpha is kept for the Studio Pop cut-out.
    let alphaFile: string | null = null;
    const rawBytes = await deps.files.download(video.raw_path);
    if (isWebmBytes(rawBytes)) {
      const webmFile = path.join(workDir, "raw.webm");
      await writeFile(webmFile, rawBytes);
      await deps.ffmpeg(flattenTransparentArgs({ input: webmFile, output: rawFile }), { timeoutS: CUTOUT.transparent_timeout_s });
      alphaFile = (await (deps.probeAlpha ?? probeAlpha)(webmFile).catch(() => false)) ? webmFile : null;
    } else {
      await writeFile(rawFile, rawBytes);
    }

    /** The soft sounds for these scenes and button presses, or null (silent kit, or it failed). */
    /** `own`: a template's own sounds (Studio Pop), used as they are, whatever the kit. */
    const makeSfx = async (scenes: { type: SceneType; start_s: number }[] | null, clicks: number[], durationS: number, own?: SfxCue[] | null) => {
      const cues = own && own.length > 0 ? own : scenes ? sfxCues(scenes, job.styleKit, clicks) : [];
      if (cues.length === 0) return null;
      const file = path.join(workDir, "sfx.wav");
      try {
        await deps.ffmpeg(buildSfxArgs({ cues, durationS, output: file }), { timeoutS: EDIT.loudness_timeout_s });
        return file;
      } catch (error) {
        logAdminError("[edit] sound effects failed; the video is made without them", { videoId: video.id }, error);
        return null;
      }
    };

    // A music / volume change: the picture stays, only the sound is mixed again. (A label or trial
    // mark that is now needed and was not there means a full edit instead.)
    const remix = job.audioOnly;
    if (remix && remix.manifest.ai_label === (job.aiLabel || video.ai_label) && remix.manifest.watermark === (job.watermark || video.watermark)) {
      const before = remix.manifest;
      if (!remix.fromPath.startsWith(`final/${video.brand_id}/${video.id}/`)) throw refuse("the finished file does not match this video");
      const pictureFile = path.join(workDir, "picture.mp4");
      await writeFile(pictureFile, await deps.files.download(remix.fromPath));
      enter("probe");
      const lengthS = await (deps.probeDurationS ?? probeDurationS)(rawFile);
      enter("music");
      const track = deps.music ? deps.music.pick(video.id) : await pickMusicBed(video.id, workDir, undefined, job.musicName);
      // The finished picture keeps its end card (if any): the sound runs on over it, as before.
      const holdS = endHoldFor(before.end_card_s ?? 0);
      const sounds = await makeSfx(before.scenes, before.cta_clicks ?? [], lengthS + holdS, before.sfx_cues);
      enter("loudness");
      const loud = parseLoudnormJson(
        (await deps.ffmpeg(buildLoudnessMeasureArgs({ input: rawFile, musicPath: track.file, durationS: lengthS, sfxPath: sounds, musicGainDb: job.musicGainDb, holdS }), { timeoutS: EDIT.loudness_timeout_s })).stderr,
      );
      enter("ffmpeg");
      const mixed = path.join(workDir, "final.mp4");
      await deps.ffmpeg(
        buildRemixArgs({ voice: rawFile, picture: pictureFile, output: mixed, durationS: lengthS, musicPath: track.file, musicGainDb: job.musicGainDb, sfxPath: sounds, loudness: loud, holdS }),
      );
      if ((await stat(mixed)).size === 0) throw new Error("ffmpeg wrote an empty file");
      enter("upload");
      uploadStarted = true;
      await deps.files.upload(finalPath, new Uint8Array(await readFile(mixed)), "video/mp4");
      deps.progress?.(100, "done");
      took.push(`upload=${Math.round((Date.now() - stageAt) / 100) / 10}s`);
      console.info(`[edit] timing (sound only) video=${video.id} total=${Math.round((Date.now() - startedAt) / 1000)}s ${took.join(" ")}`);
      const remixed: EditManifest = {
        ...before,
        music: { bed_id: track.id, gain_db: job.musicGainDb ?? MUSIC.bed_gain_db, ...(job.musicGainDb !== undefined ? { chosen: true } : {}) },
        revision: job.revision,
        revisions: job.revisions,
      };
      const status = before.not_applied.length > 0 ? "team_review" : "final_qa";
      const why = status === "team_review" ? missingExtrasMessage(before.not_applied) : null;
      if (!(await deps.store.finishEdit(video.id, run, { status, final_path: finalPath, error: why, edit_manifest: remixed }))) return await superseded();
      promoted = true;
      return await afterPromotion(
        status,
        why ? EXTRAS_TEAM_REASON : null,
        why ? { status: "needs_team", finalPath, notApplied: before.not_applied, reason: why } : { status: "edited", finalPath, notApplied: [] },
      );
    }

    enter("transcript");
    let transcript = job.transcript ?? null;
    if (!transcript) {
      const saved = transcriptSchema.safeParse(video.transcript);
      if (saved.success) transcript = saved.data;
    }
    if (!transcript) {
      transcript = transcriptSchema.parse(await (deps.stt ?? getSttProvider()).transcribe({ audioPath: rawFile }));
      // p5-a: a run that lost the claim while transcribing writes nothing and stops.
      if (!(await deps.store.saveTranscript(video.id, run, transcript))) return await superseded();
    }
    const captionsFile = path.join(workDir, "captions.ass");
    await writeFile(
      captionsFile,
      buildAss({
        displayText: job.displayText,
        transcript,
        style: job.captionStyle,
        brandColour: job.brandColour,
        emphasisWords: job.editPlan.emphasis_words,
      }),
      "utf8",
    );

    enter("fonts");
    const fontsDir = deps.fontsDir ?? captionFontsDir();
    try {
      await Promise.all(Object.values(CAPTION_STYLES).map((s) => access(path.join(fontsDir, s.font_file))));
    } catch (error) {
      throw new PlainError(EDIT_ERRORS.fonts, { cause: error });
    }

    enter("probe");
    const durationS = await (deps.probeDurationS ?? probeDurationS)(rawFile);

    const provider = deps.broll ?? getBrollProvider();
    const brollCredits: EditManifest["broll_credits"] = [];
    const usedClips = new Set<string>();
    // p5-b2: clips Gate 5 rejected (stray text/logo) are never picked again for this video.
    const avoided = new Set(job.avoidBrollClips);
    /** The caption words said between two times: the line a stock clip would cover. */
    const lineBetween = (from: number, to: number) =>
      alignWords(job.displayText, transcript!)
        .filter((w) => w.start_s >= from - 0.05 && w.start_s < to)
        .map((w) => w.text)
        .join(" ")
        .slice(0, 600);
    /** A photo for `keyword` that fits `line`, not used yet. A failed photo search is not an error. */
    const findPhoto = async (keyword: string, line: string, orientation: Orientation, prefer?: string) => {
      const director = deps.director;
      const pick = director && line ? { context: line, choose: (images: ClaudeImage[]) => director.pick({ line, search: keyword, images }) } : undefined;
      const found = (await provider.searchPhotos?.(keyword, { orientation, ...(pick ? { pick } : {}), ...(prefer ? { prefer } : {}) }).catch((error) => {
        logAdminError("[edit] photo search failed", { videoId: video.id }, error);
        return [];
      })) ?? [];
      for (const c of found) if (c.cleanup && !brollCleanups.includes(c.cleanup)) brollCleanups.push(c.cleanup);
      const photo = found.find((c) => !avoided.has(c.id) && !usedClips.has(c.id));
      if (!photo) return null;
      usedClips.add(photo.id);
      if (photo.credit && !brollCredits.some((c) => c.clip === photo.id)) brollCredits.push({ clip: photo.id, ...photo.credit });
      return photo;
    };
    /** The best clip for `keyword` at least `minS` long: fits `line`, not avoided, unused first. Files are always cleaned up. */
    const findClip = async (keyword: string, minS: number, line: string, orientation: Orientation = "portrait", prefer?: string) => {
      const director = deps.director;
      const pick = director && line ? { context: line, choose: (images: ClaudeImage[]) => director.pick({ line, search: keyword, images }) } : undefined;
      const found = await provider.search(keyword, { orientation, minDuration_s: minS, ...(pick ? { pick } : {}), ...(prefer ? { prefer } : {}) });
      // Audit fix 21: every downloaded file is removed after the edit, used or not.
      for (const c of found) if (c.cleanup && !brollCleanups.includes(c.cleanup)) brollCleanups.push(c.cleanup);
      const clips = found.filter((c) => !avoided.has(c.id));
      const clip = clips.find((c) => !usedClips.has(c.id)) ?? clips[0];
      if (!clip) return null;
      usedClips.add(clip.id);
      // Audit fix 22: credit for every stock clip in the video.
      if (clip.credit && !brollCredits.some((c) => c.clip === clip.id)) brollCredits.push({ clip: clip.id, ...clip.credit });
      return clip;
    };

    /** What was drawn, saved for a later re-edit. */
    let drawnPlan: ScenePlan | null = null;
    /**
     * A saved plan, drawn again: the same clip for each search when it is still offered, new ones
     * only where the team asked. A search that now finds nothing becomes a card over the face.
     */
    const replan = async (plan: ScenePlan, media: ScenesMedia, clipIds: Record<string, string>, photoIds: Record<string, string>) => {
      const scenes = plan.scenes.map((s) => ({ ...s }));
      for (const scene of scenes) {
        const wanted = (scene.broll ?? "").split("|").map((x) => x.trim()).filter(Boolean);
        const line = lineBetween(scene.start_s, scene.end_s);
        const wide: Orientation = scene.type === "split" ? "landscape" : "portrait";
        const minS = Math.min(SCENES.min_clip_s, scene.end_s - scene.start_s);
        const photoFor = async (label: string) => {
          if (photoIds[label]) return true;
          const photo = await findPhoto(label, line, wide, plan.photos[label]);
          if (!photo) return false;
          media.photos![label] = { file: photo.file, width: photo.width, height: photo.height };
          photoIds[label] = photo.id;
          return true;
        };
        if (BROLL_SCENES.includes(scene.type)) {
          let complete = wanted.length > 0;
          for (const label of wanted) {
            if (clipIds[label]) continue;
            if (!scene.still) {
              const clip = await findClip(label, minS, line, wide, plan.clips[label]);
              if (clip) {
                media.broll[label] = { file: clip.file, duration_s: clip.duration_s, width: clip.width, height: clip.height };
                clipIds[label] = clip.id;
                continue;
              }
            }
            if (!(scene.type === "split" && (await photoFor(label)))) complete = false;
          }
          if (!complete) Object.assign(scene, { type: "side_card" as const, card: "lower" as const, still: undefined, look: undefined });
        } else if (scene.type === "side_card" && scene.photo && !(await photoFor(scene.photo))) {
          delete scene.photo;
        }
      }
      return scenes;
    };

    /** Searches the scene clips, builds the props and renders the scenes picture. Throws on any failure. */
    const makeScenes = async (
      beats: Beat[],
      backups: Record<string, string>,
    ): Promise<{ file: string; scenes: NonNullable<EditManifest["scenes"]> }> => {
      const parts = (b: string | undefined) => (b ?? "").split("|").map((x) => x.trim()).filter(Boolean);
      const media: ScenesMedia = { face: { file: rawFile, duration_s: durationS }, broll: {}, photos: {} };
      const clipIds: Record<string, string> = {};
      // One clip per b-roll label of the planned picture scenes.
      const photoIds: Record<string, string> = {};
      const seed = [...video.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
      const plan = async () => {
        // Lines about progress get a bar (lib/style-kits.ts progressIn).
        const told = beats.map((b) => {
          const progress = progressIn(lineBetween(b.start_s, b.end_s));
          return progress ? { ...b, progress } : b;
        });
        /** A split screen shows its footage whole, so it wants wide footage. */
        const shape = (type: string): Orientation => (type === "split" ? "landscape" : "portrait");
        for (const scene of planScenes(told, job.styleKit).filter((x) => BROLL_SCENES.includes(x.type))) {
          for (const label of parts(scene.broll)) {
            if (clipIds[label]) continue;
            const minS = Math.min(SCENES.min_clip_s, scene.end_s - scene.start_s);
            const line = lineBetween(scene.start_s, scene.end_s);
            // Nothing fits the first search: the second one from the director.
            const wide = shape(scene.type);
            const clip = (await findClip(label, minS, line, wide)) ?? (backups[label] ? await findClip(backups[label]!, minS, line, wide) : null);
            if (!clip) continue;
            media.broll[label] = { file: clip.file, duration_s: clip.duration_s, width: clip.width, height: clip.height };
            clipIds[label] = clip.id;
          }
        }
        // No video: a photo for that part (split screens and cards move over it).
        const first = planScenes(told, job.styleKit, { seed, videoMissing: (label) => !clipIds[label] });
        for (const scene of first) {
          const label = parts(scene.broll)[0];
          if (!label || clipIds[label] || photoIds[label] || (scene.type !== "side_card" && scene.type !== "split")) continue;
          const line = lineBetween(scene.start_s, scene.end_s);
          const wide = shape(scene.type);
          const photo = (await findPhoto(label, line, wide)) ?? (backups[label] ? await findPhoto(backups[label]!, line, wide) : null);
          if (!photo) continue;
          media.photos![label] = { file: photo.file, width: photo.width, height: photo.height };
          photoIds[label] = photo.id;
        }
        // Same rhythm again, now knowing what was found.
        return planScenes(told, job.styleKit, { seed, videoMissing: (label) => !clipIds[label], hasPhoto: (label) => Boolean(photoIds[label]) });
      };
      const scenes = job.savedPlan ? await replan(job.savedPlan, media, clipIds, photoIds) : await plan();
      drawnPlan = { scenes, clips: clipIds, photos: photoIds, kit: job.styleKit };
      const props: StyleTemplateProps = {
        kit: job.styleKit,
        duration_s: Math.round(durationS * 1000) / 1000,
        tag: job.scenesBrand?.tag ?? (job.plainScreen ? "" : "QUICK TIP"),
        role_label: job.scenesBrand?.role_label ?? "",
        headline: job.hook,
        headline_key: headlineKey(job.hook, job.editPlan.emphasis_words),
        // The same pages the .ass captions would use (Gate 4 checks them from the manifest).
        pages: groupPages(alignWords(job.displayText, transcript), job.captionStyle).map((page) =>
          page.lines.flat().map((w) => ({ text: w.text, start_s: w.start_s, end_s: w.end_s })),
        ),
        caption_style: job.captionStyle,
        scenes,
        emphasis: job.editPlan.emphasis_words,
        buttons: ctaButtons(alignWords(job.displayText, transcript), job.cta, durationS),
        variant: seed,
        broll: {},
        photos: {},
        face: null,
        name: job.scenesBrand?.name ?? "",
        handle: "",
        cta: "Follow for more",
        trial: job.watermark || video.watermark,
      };
      const outFile = path.join(workDir, "scenes.mp4");
      const render = deps.scenes ?? (async (input: Parameters<NonNullable<EditDeps["scenes"]>>[0]) => (await import("@/lib/scenes-render")).renderScenesVideo(input));
      deps.progress?.(SCENES_SEARCH_END, "drawing");
      const onProgress = (fraction: number) => deps.progress?.(SCENES_SEARCH_END + fraction * (SCENES_RENDER_END - SCENES_SEARCH_END), "drawing");
      const limitS = Math.max(SCENES.render_timeout_s, durationS * SCENES.render_timeout_per_video_s);
      const done = await withTimeout(render({ props, media, fontsDir, workDir, outFile, onProgress }), limitS * 1000, "scenes video");
      console.info(`[edit] scenes render video=${video.id} frames=${done.frames} render=${done.render_s}s`);
      if ((await stat(outFile)).size === 0) throw new Error("the scenes video file is empty");
      console.info(`[edit] scenes video=${video.id} kit=${job.styleKit} scenes=${scenes.map((x) => x.type).join(",")}`);
      return {
        file: outFile,
        scenes: scenes.map((x) => ({
          type: x.type,
          start_s: x.start_s,
          end_s: x.end_s,
          clips: BROLL_SCENES.includes(x.type)
            ? parts(x.broll).map((l) => clipIds[l] ?? photoIds[l]).filter(Boolean)
            : x.photo
              ? [photoIds[x.photo]!]
              : [],
        })),
      };
    };

    /**
     * A video on the client's template (the B-roll pick): the chosen clip or photo of each part is
     * downloaded (a failed download, or a clip Gate 5 rejected, makes that part a design over the
     * speaker), the template's planner places the splits, Remotion draws the picture.
     */
    const makeTemplate = async (
      given: TemplatePlan,
    ): Promise<{ file: string; scenes: NonNullable<EditManifest["scenes"]>; clicks: number[]; cues?: SfxCue[]; plan: TemplatePlan; cardS: number }> => {
      let plan: TemplatePlan = { ...given, parts: given.parts.map((p) => ({ ...p })) };
      // New pictures for some parts ("Pick new B-roll" on an upload, "New pictures" in the Cards box).
      if (given.renew_parts?.length || given.card_fixes?.some((f) => f.renew)) {
        if (deps.stock && deps.director) {
          deps.progress?.(SCENES_SEARCH_END * 0.2, "searching");
          const renewal = await renewBroll(plan, { search: deps.stock.search, loadPreview: deps.stock.loadPreview, director: deps.director }, avoided);
          plan = renewal.plan;
          console.info(`[edit] new b-roll video=${video.id} renewed=${renewal.renewed.join(",") || "none"} kept=${renewal.kept.join(",") || "none"}`);
        } else {
          plan = withoutRenew(plan);
          console.warn(`[edit] new b-roll asked for video=${video.id} but this edit has no stock search; the pictures stay`);
        }
      }
      const download = deps.cardDownload ?? (await import("@/lib/stock-cards")).downloadCard;
      const media: Record<string, { file: string; duration_s: number; still?: boolean }> = {};
      const labels: Record<number, string> = {};
      const idOf: Record<string, string> = {};
      for (const part of plan.parts) {
        const card = part.media;
        if (!card) continue;
        if (avoided.has(card.id)) {
          part.media = null;
          continue;
        }
        try {
          const clip = await download(card, workDir);
          const label = `part-${part.n}`;
          media[label] = { file: clip.file, duration_s: clip.duration_s > 0 ? clip.duration_s : 8, ...(card.kind === "photo" ? { still: true } : {}) };
          labels[part.n] = label;
          idOf[label] = card.id;
          usedClips.add(card.id);
          if (!brollCredits.some((c) => c.clip === card.id)) brollCredits.push({ clip: card.id, ...card.credit });
        } catch (error) {
          logAdminError("[edit] a chosen clip could not be downloaded; that part gets a design", { videoId: video.id, clip: card.id }, error);
          part.media = null;
        }
      }
      const words = alignWords(job.displayText, transcript!);
      // Where the face really is, measured once per video and kept in the plan for re-edits (owner,
      // 11 Dec 2026: the circle must show the whole face). Not found = the designed place.
      if (plan.face_fit === undefined && deps.findFace) {
        plan.face_fit = await deps.findFace(rawFile, durationS, workDir).catch(() => null);
        console.info(`[edit] face video=${video.id} ${plan.face_fit ? `x=${plan.face_fit.x} y=${plan.face_fit.y} size=${plan.face_fit.size}` : "not found"}`);
      }
      const scenes = planTemplateScenes(VIDEO_TEMPLATES[plan.template], templatePartsFor(plan, labels), { noCircle: plan.no_circle });
      const last = plan.parts.at(-1)!;
      const follow = last.role === "cta" ? followAt(words, last.start_s) : undefined;
      // The closing brand card (owner, 11 Dec 2026): EDIT.end_card_s after the voice, the speaker's
      // still picture taken in a pause between words (not talking).
      const cardS = EDIT.end_card_s;
      const voiceS = Math.round(durationS * 1000) / 1000;
      // The real pauses in the voice (silencedetect); a failure only means the first frame is used.
      const stillMoment = async () => {
        try {
          const { stderr } = await deps.ffmpeg(
            ["-nostdin", "-hide_banner", "-nostats", "-loglevel", "info", "-i", rawFile, "-vn", "-af", `silencedetect=noise=${AUDIO_QA.silence_noise_db}dB:d=${STILL_PAUSE_S}`, "-f", "null", "-"],
            { timeoutS: EDIT.probe_timeout_s },
          );
          return stillMomentS(parseSilenceRanges(stderr, durationS), durationS);
        } catch (error) {
          logAdminError("[edit] pauses not measured; the end card uses the first frame", { videoId: video.id }, error);
          return 0;
        }
      };
      if (isStudioTemplate(plan.template)) {
        // Studio Pop (owner, 16 Dec 2026): the other fitting pictures of each part are downloaded too
        // (reel cards, wall cards, the phone feed); a failed one is left out.
        const partMedia: Record<number, string[]> = {};
        // Every picture of the part, also the ones the team left out (the QA preview shows the system's choice).
        const allPartMedia: Record<number, string[]> = {};
        for (const part of plan.parts) {
          let list = labels[part.n] ? [labels[part.n]!] : [];
          for (const [k, card] of (part.media ? (part.more_media ?? []) : []).entries()) {
            if (avoided.has(card.id) || usedClips.has(card.id)) continue;
            try {
              const clip = await download(card, workDir);
              const label = `part-${part.n}-${k + 1}`;
              media[label] = { file: clip.file, duration_s: clip.duration_s > 0 ? clip.duration_s : 8, ...(card.kind === "photo" ? { still: true } : {}) };
              idOf[label] = card.id;
              usedClips.add(card.id);
              if (!brollCredits.some((c) => c.clip === card.id)) brollCredits.push({ clip: card.id, ...card.credit });
              list.push(label);
            } catch (error) {
              logAdminError("[edit] an extra Studio Pop picture could not be downloaded; left out", { videoId: video.id, clip: card.id }, error);
            }
          }
          // A clip filmed for a green screen is never shown when the part has another, and an almost black
          // clip looks like an empty frame on the black studio; the plan forgets them too, so
          // the QA boxes and the next edit show the same pictures as the video.
          if (list.length > 1) {
            const seenAs = Object.fromEntries(
              await Promise.all(list.map(async (l) => [l, await clipLook(media[l]!.file, media[l]!.still === true, { ffmpeg: deps.ffmpeg, workDir, name: l })] as const)),
            );
            const shown = goodPictures(list, seenAs, plan.template === "black_studio");
            if (shown.length < list.length) {
              const cards = [part.media!, ...(part.more_media ?? [])];
              const kept = shown.flatMap((l) => cards.filter((c) => c.id === idOf[l]));
              console.info(`[edit] dark or green-screen pictures left out video=${video.id} part=${part.n} ${list.filter((l) => !shown.includes(l)).map((l) => `${idOf[l]}=${Math.round(seenAs[l]?.light ?? 0)}/${Math.round((seenAs[l]?.green ?? 0) * 100)}%`).join(",")}`);
              part.media = kept[0]!;
              part.more_media = kept.slice(1);
              list = shown;
            }
          }
          // The team left these pictures out (QA box "Cards on screen"): never shown in this part.
          const hidden = new Set(plan.card_fixes?.find((f) => f.part === part.n)?.hide ?? []);
          allPartMedia[part.n] = list;
          partMedia[part.n] = list.filter((label) => !hidden.has(idOf[label] ?? ""));
        }
        // The saved blocks, checked again against the pictures that really arrived (a block that lost its clips changes).
        const counts = Object.fromEntries(plan.parts.map((p) => [p.n, partMedia[p.n]?.length ?? 0]));
        const direction = applyStudioRules(studioInputsOf(plan.parts, counts), plan.studio?.parts ?? null);
        // The script's mood: Claude's (saved with the blocks), else what the words say now.
        const mood = plan.studio?.mood ?? direction.mood ?? "tips";
        plan.studio = { by: plan.studio?.by ?? "rules", parts: direction.parts, mood, ...(plan.studio?.looks ? { looks: plan.studio.looks } : {}) };
        // The speaker cut out: from HeyGen's own transparent render when there is one (seconds), else
        // MODNet (lib/cutout.ts, Upload & Edit); none or a failure = the speaker's own video fills the frame.
        const fromAlpha = async (file: string): Promise<string | null> => {
          const person = path.join(workDir, "person.webm");
          try {
            await deps.ffmpeg(alphaPersonArgs({ input: file, output: person }), { timeoutS: CUTOUT.transparent_timeout_s });
            return person;
          } catch (error) {
            logAdminError("[edit] the transparent render could not be cut out; Studio Pop uses the full picture", { videoId: video.id }, error);
            return null;
          }
        };
        const personFile = alphaFile
          ? await fromAlpha(alphaFile)
          : deps.cutout
          ? await deps.cutout(rawFile, durationS, workDir, (fraction) => deps.progress?.(STAGE_START.scenes! + fraction * (SCENES_SEARCH_END - STAGE_START.scenes!), "cutting out")).catch((error) => {
              logAdminError("[edit] speaker cut-out failed; Studio Pop uses the full picture", { videoId: video.id }, error);
              return null;
            })
          : null;
        // Where the speaker really is, part by part (owner, 17 Dec 2026: an upload can be any kind of
        // video, also one that is already edited). The main face replaces the six-frame guess; parts
        // without the speaker play the upload as it is. No track = every part as before.
        const track = deps.trackSpeaker ? await deps.trackSpeaker(rawFile, workDir).catch(() => null) : null;
        const main = track ? mainSpeaker(track) : null;
        if (main) plan.face_fit = main;
        const speakers = track ? speakerParts(track, plan.parts, plan.face_fit ?? null) : null;
        console.info(
          `[edit] speaker video=${video.id} looks=${track?.faces.length ?? 0} main=${main ? `${main.x},${main.y},${main.size}` : "none"} parts=${speakers ? speakers.map((p) => (p.present ? "S" : "-")).join("") : "not measured"}`,
        );
        // The self-check's eyes (lib/person-mask.ts): the cut-out's real shape twice a second, small.
        // A failure only means the layout keeps its estimate of the head.
        let masks: PersonMask[] | undefined;
        if (personFile) {
          const maskFile = path.join(workDir, "person-mask.raw");
          try {
            await deps.ffmpeg(personMaskArgs({ input: personFile, output: maskFile }), { timeoutS: CUTOUT.transparent_timeout_s });
            masks = readMasks(new Uint8Array(await readFile(maskFile)));
          } catch (error) {
            logAdminError("[edit] the cut-out shape could not be read; Studio Pop places words by the estimate", { videoId: video.id }, error);
          }
        }
        const askLine = last.line.replace(/\s+/g, " ").trim();
        // This video's looks (lib/studio-looks.ts): chosen once and kept by every re-edit; a new video
        // avoids what the brand's last five used, follows the script's mood and the speaker's pace.
        const looks =
          plan.studio.looks ??
          pickLooks({
            seed: video.id,
            mood,
            pace: paceOf(words),
            recent: readLooks(deps.store.recentStudioLooks ? await deps.store.recentStudioLooks(video.id, video.brand_id).catch(() => []) : []),
            cutout: personFile !== null,
          });
        plan.studio.looks = looks;
        const layoutInput = (pictures: Record<number, string[]>): Parameters<typeof layoutStudio>[0] => ({
          parts: plan.parts.map((p, i) => ({
            n: p.n,
            role: p.role,
            start_s: p.start_s,
            end_s: p.end_s,
            words: wordsIn(words, p.start_s, p.end_s),
            choice: direction.parts[i]!,
            media: pictures[p.n] ?? [],
            ...(speakers ? { speaker: speakers[i]! } : {}),
          })),
          face: plan.face_fit ?? null,
          cutout: personFile !== null,
          followText: askLine.length <= 28 ? askLine : `${askLine.slice(0, 27).replace(/\s+\S*$/, "")}…`,
          ...(follow !== undefined ? { followAt: follow } : {}),
          seed: video.id,
          looks,
          ...(masks?.length ? { masks } : {}),
          crisp,
        });
        // Black Studio places the same parts its own way (lib/black-layout.ts); everything around it is shared.
        const black = plan.template === "black_studio";
        // The pictures that stay sharp when they fill the whole screen.
        const sizeOf = Object.fromEntries(plan.parts.flatMap((p) => (p.media ? [p.media, ...(p.more_media ?? [])] : [])).map((c) => [c.id, c]));
        const crisp = Object.keys(media).filter((label) => fillsScreen(sizeOf[idOf[label] ?? ""]));
        const stillLabels = Object.keys(media).filter((label) => media[label]!.still);
        // A speaker cut out from behind a table stands on the frame's bottom (in their own room the table is there).
        const drop = black && masks?.length && plan.background?.kind !== "room" ? bodyDrop(masks) : 0;
        const layOut = (given: Parameters<typeof layoutStudio>[0]) => (black ? layoutBlack({ ...given, stills: stillLabels, drop }) : layoutStudio(given));
        const layout = layOut({
          ...layoutInput(partMedia),
          ...(plan.word_fixes?.length ? { wordFixes: plan.word_fixes } : {}),
          ...(plan.card_fixes?.length ? { cardShows: plan.card_fixes.map((f) => ({ part: f.part, show: f.show, ...(f.place ? { place: f.place } : {}) })) } : {}),
        });
        // The system's own choice, without the team's hand fixes: what the QA boxes show as "the system's".
        const handFixed = Boolean(plan.word_fixes?.length || plan.card_fixes?.length);
        const system = handFixed ? layOut(layoutInput(allPartMedia)) : layout;
        const { busy, word_places: _wordPlaces, card_places: _cardPlaces, word_spots: _wordSpots, ...drawnLayout } = layout;
        // Where the system put each big word and how it showed the pictures, for the QA boxes.
        plan.word_places = system.word_places;
        plan.card_places = system.card_places;
        console.info(
          `[edit] studio looks video=${video.id} mood=${looks.mood} pace=${looks.pace} cards=${looks.cards} words=${looks.words.join("+")} helix=${looks.helix} cuts=${looks.cuts.join("+")} camera=${looks.camera} texture=${looks.texture} fonts=${looks.fonts} longest_quiet=${busy.longest_gap_s}s new_per_10s=${busy.per_10s} filled=${busy.filled} self_check_parts=${busy.parts_measured} words_moved=${busy.words_moved}`,
        );
        // What stands behind the cut-out speaker (owner, 16 Dec 2026). A photo is fetched from
        // storage; if it cannot be, the soft studio is used instead (the edit goes on).
        let background: StudioBackground | null = plan.background ?? null;
        if (background?.kind === "photo" && background.photo) {
          try {
            const file = path.join(workDir, `background${path.extname(background.photo)}`);
            await writeFile(file, await deps.files.download(background.photo));
            media.background = { file, duration_s: 1, still: true };
          } catch (error) {
            logAdminError("[edit] the background photo could not be fetched; the studio background is used", { videoId: video.id }, error);
            background = DEFAULT_BACKGROUND;
          }
        }
        const studioProps: StudioReelProps = {
          duration_s: Math.round((durationS + cardS) * 1000) / 1000,
          ...(black ? BLACK_VARIANT : {}),
          ...(background ? { background } : {}),
          person: null,
          face: null,
          media: {},
          ...drawnLayout,
          words: words.map((w) => ({ text: w.text, start_s: w.start_s, end_s: w.end_s })),
          ...(plan.colour ? { colour: plan.colour } : {}),
          name: job.scenesBrand?.name ?? "",
          role: job.scenesBrand?.role_label ?? "",
          // The end card's still must show the speaker (an edited upload pauses on number screens too).
          ...(cardS > 0 ? { end_card: { start_s: voiceS, still_s: speakerStill(track, await stillMoment()) } } : {}),
          ...(plan.face_fit || plan.face_adjust ? { face_place: { fit: plan.face_fit ?? null, adjust: plan.face_adjust ?? null } } : {}),
        };
        const studioFile = path.join(workDir, "studio.mp4");
        // The QA boxes' live preview (owner, 18 Dec 2026): per part with a big word or pictures, one
        // moment drawn as separate pictures (lib/studio-preview.ts), from the system's own layout.
        const preview = studioPreviewPlan({
          system,
          cutout: personFile !== null,
          parts: plan.parts.map((p) => ({ n: p.n, pictures: allPartMedia[p.n] ?? [] })),
          idOf,
          workDir,
          black,
          options: (n, show) => layOut({ ...layoutInput(allPartMedia), cardShows: [{ part: n, show }] }),
        });
        const { word_places: _sp, card_places: _sc, word_spots: _sw, busy: _sb, ...systemDrawn } = system;
        const stills = preview.stills.map((st) => ({ ...st, props: systemDrawn }));
        const drawStudio = deps.studio ?? (async (input: Parameters<NonNullable<EditDeps["studio"]>>[0]) => (await import("@/lib/scenes-render")).renderStudioVideo(input));
        deps.progress?.(SCENES_SEARCH_END, "drawing");
        const drawn = await withTimeout(
          drawStudio({
            props: studioProps,
            face: { file: rawFile, duration_s: durationS },
            person: personFile ? { file: personFile } : null,
            media,
            fontsDir,
            workDir,
            outFile: studioFile,
            onProgress: (fraction: number) => deps.progress?.(SCENES_SEARCH_END + fraction * (SCENES_RENDER_END - SCENES_SEARCH_END), "drawing"),
            ...(stills.length ? { stills } : {}),
          }),
          Math.max(SCENES.render_timeout_s, durationS * SCENES.render_timeout_per_video_s) * 1000,
          "studio video",
        );
        // The preview pictures that were drawn go next to the video; the last edit's are removed.
        const oldPreviews = (plan.previews ?? []).flatMap((p) => [p.plate, p.person, p.word?.src]).filter((x): x is string => Boolean(x));
        plan.previews = await savePreviews(preview.previews, deps.files, (name) => previewPathFor(video.brand_id, video.id, run, name));
        const keep = new Set(plan.previews.flatMap((p) => [p.plate, p.person, p.word?.src]));
        for (const old of oldPreviews) if (!keep.has(old)) await deps.files.remove(old).catch(() => undefined);
        if ((await stat(studioFile)).size === 0) throw new Error("the Studio Pop video file is empty");
        // The safety net for videos nobody thought of: where the drawn picture is empty while the
        // upload at that moment is not, the drawing went wrong; the plain edit is made instead.
        if (deps.smallFrames) {
          const [drawnFrames, uploadFrames] = await Promise.all([deps.smallFrames(studioFile, workDir, "check-drawn"), deps.smallFrames(rawFile, workDir, "check-upload")]);
          const gap = emptyStretch(drawnFrames, uploadFrames, 1 / TRACK_FPS, voiceS, black ? EMPTY_FLAT_BLACK : EMPTY_FLAT);
          if (gap.length_s >= EMPTY_MAX_S) throw new Error(`the Studio Pop picture is empty for ${gap.length_s} s from ${gap.start_s} s`);
        }
        console.info(
          `[edit] studio video=${video.id} frames=${drawn.frames} render=${drawn.render_s}s cutout=${personFile ? "yes" : "no"} blocks=${direction.parts.map((p) => p.block).join(",")}`,
        );
        // Picture blocks count as stock scenes (Gate 5 looks at their clips; a whoosh as they come in), the rest as cards (a pop).
        const PICTURE_BLOCKS = new Set(["reels", "wall", "phone", "photos"]);
        const clicks = layout.beats
          .flatMap((b) => b.els.flatMap((el) => (el.kind === "pointer" ? el.clicks : el.kind === "drag" ? [el.pressAt, el.releaseAt] : el.kind === "follow" ? [el.clickAt] : [])))
          .sort((a, b) => a - b);
        return {
          file: studioFile,
          scenes: [
            ...plan.parts.map((p, i) => {
              // Black Studio shows a part's pictures in its own scenes, whatever the block is called.
              const blackShow = black ? layout.card_places.find((c) => c.part === p.n)?.show : undefined;
              const chosen = direction.parts[i]!.block;
              const block = black ? (blackShow && blackShow !== "none" ? "photos" : chosen === "number" ? "number" : "big_word") : chosen;
              const ids = (partMedia[p.n] ?? []).flatMap((label) => (idOf[label] ? [idOf[label]!] : []));
              return {
                type: PICTURE_BLOCKS.has(block) && ids.length > 0 ? ("split" as const) : block === "number" ? ("stat" as const) : i === 0 ? ("full_face" as const) : ("face_card" as const),
                start_s: p.start_s,
                end_s: p.end_s,
                clips: PICTURE_BLOCKS.has(block) ? ids : [],
              };
            }),
            ...(cardS > 0 ? [{ type: "end_card" as const, start_s: voiceS, end_s: studioProps.duration_s, clips: [] }] : []),
          ],
          clicks,
          // Studio Pop has the brown-chair reel's sounds (taps, hits, whooshes), read from what it draws.
          cues: [
            ...studioSfxCues(layout, studioProps.duration_s),
            // Its own end card's pop, swipe and click (remotion/studio/StudioReel.tsx StudioEndCard).
            ...(cardS > 0 ? studioEndCardCues(voiceS, false) : []),
          ].sort((a, b) => a.at_s - b.at_s),
          plan,
          cardS,
        };
      }
      const props: TemplateReelProps = {
        template: plan.template,
        duration_s: Math.round((durationS + cardS) * 1000) / 1000,
        face: null,
        media: {},
        words: words.map((w) => ({ text: w.text, start_s: w.start_s, end_s: w.end_s })),
        scenes,
        name: job.scenesBrand?.name ?? "",
        role: job.scenesBrand?.role_label ?? "",
        handle: "",
        ...(follow !== undefined ? { follow_at_s: follow } : {}),
        ...(plan.template === "breaking_news" ? { ticker: job.hook.slice(0, 140) } : {}),
        ...(plan.colour ? { colour: plan.colour } : {}),
        ...(cardS > 0 ? { end_card: { start_s: voiceS, still_s: await stillMoment() } } : {}),
        ...(plan.face_fit || plan.face_adjust
          ? {
              face_place: {
                fit: plan.face_fit ?? null,
                adjust: plan.face_adjust ?? null,
              },
            }
          : {}),
      };
      const outFile = path.join(workDir, "template.mp4");
      const render =
        deps.template ?? (async (input: Parameters<NonNullable<EditDeps["template"]>>[0]) => (await import("@/lib/scenes-render")).renderTemplateVideo(input));
      deps.progress?.(SCENES_SEARCH_END, "drawing");
      const onProgress = (fraction: number) => deps.progress?.(SCENES_SEARCH_END + fraction * (SCENES_RENDER_END - SCENES_SEARCH_END), "drawing");
      const limitS = Math.max(SCENES.render_timeout_s, durationS * SCENES.render_timeout_per_video_s);
      const done = await withTimeout(
        render({ props, face: { file: rawFile, duration_s: durationS }, media, fontsDir, workDir, outFile, onProgress }),
        limitS * 1000,
        "template video",
      );
      if ((await stat(outFile)).size === 0) throw new Error("the template video file is empty");
      console.info(
        `[edit] template video=${video.id} template=${plan.template} frames=${done.frames} render=${done.render_s}s scenes=${scenes.map((x) => x.shape ?? x.kind).join(",")}`,
      );
      return {
        file: outFile,
        scenes: [
          ...scenes.map((x) => ({
            type: x.kind === "split" ? ("split" as const) : ("full_face" as const),
            start_s: x.start_s,
            end_s: x.end_s,
            clips: x.kind === "split" && x.broll && idOf[x.broll] ? [idOf[x.broll]!] : [],
          })),
          ...(cardS > 0 ? [{ type: "end_card" as const, start_s: voiceS, end_s: props.duration_s, clips: [] }] : []),
        ],
        clicks: follow !== undefined ? [follow] : [],
        plan,
        cardS,
      };
    };

    // Scenes video (VIDEO_SCENES=remotion): beats -> timed beats -> the kit's scenes -> stock clips for
    // the b-roll scenes -> Remotion draws the whole picture. Any failure -> the plain edit below.
    let scenesVideo: { path: string; tail_s?: number } | null = null;
    let scenesRenderer: EditManifest["scenes_renderer"] = "none";
    let scenesManifest: EditManifest["scenes"] = null;
    let timed: Beat[] | null = null;
    let backups: Record<string, string> = {};
    let planBy: "ai" | "script" = "script";
    let templateClicks: number[] | null = null;
    let templateCues: SfxCue[] | null = null;
    let templateDrawn: TemplatePlan | null = null;
    if (job.templatePlan) {
      // The client's template with the admin's choices. Any failure → the plain edit (the team sees it).
      enter("scenes");
      try {
        const made = await makeTemplate(job.templatePlan);
        scenesVideo = { path: made.file, ...(made.cardS > 0 ? { tail_s: made.cardS } : {}) };
        scenesManifest = made.scenes;
        scenesRenderer = "remotion";
        templateClicks = made.clicks;
        templateCues = made.cues ?? null;
        templateDrawn = made.plan;
        planBy = "ai";
      } catch (error) {
        scenesRenderer = "fallback";
        logAdminError("[edit] template video failed; making the plain edit", { videoId: video.id }, error);
      }
    } else if (job.savedPlan) {
      // The plan is already timed; the beats are not needed.
      timed = job.savedPlan.scenes.map((s) => ({ role: "story" as const, start_s: s.start_s, end_s: s.end_s }));
    } else if (job.sceneRenderer === "remotion") {
      const words = alignWords(job.displayText, transcript);
      if (deps.director) {
        enter("director");
        try {
          const plan = await deps.director.direct({
            displayText: job.displayText,
            hook: job.hook,
            cta: job.cta,
            format: job.format,
            durationS,
            styleKit: job.styleKit,
          });
          timed = timeBeats(plan.beats, words, durationS);
          if (timed) {
            backups = plan.backups;
            planBy = "ai";
          }
        } catch (error) {
          logAdminError("[edit] scene director failed; using the scenes of the script", { videoId: video.id }, error);
        }
      }
      timed ??= timeBeats(job.editPlan.beats, words, durationS);
    }
    if (timed) {
      enter("scenes");
      try {
        const made = await makeScenes(timed, backups);
        scenesVideo = { path: made.file };
        scenesManifest = made.scenes;
        scenesRenderer = "remotion";
      } catch (error) {
        scenesRenderer = "fallback";
        logAdminError("[edit] scenes video failed; making the plain edit", { videoId: video.id }, error);
      }
    }

    // p4-b2: b-roll. The plan is pure (lib/broll.ts); each cut gets the provider's best clip
    // that is long enough, a different clip per cut when there is one. A cut with no clip is dropped.
    // A scenes video already holds its b-roll: no cut-ins then.
    enter("broll");
    const plan = scenesVideo
      ? null
      : planBroll({
          words: alignWords(job.displayText, transcript),
          moments: job.editPlan.broll_moments,
          keywords: job.brollKeywords,
          format: job.format,
          durationS,
          hook: job.hook,
          cta: job.cta,
        });
    const broll: BrollCut[] = [];
    const brollClips: string[] = [];
    for (const cut of plan?.cuts ?? []) {
      const clip = await findClip(cut.keyword, cut.duration_s, lineBetween(cut.start_s - 1, cut.start_s + cut.duration_s + 1));
      if (!clip) continue;
      broll.push({ path: clip.file, start_s: cut.start_s, duration_s: cut.duration_s });
      brollClips.push(clip.id);
    }
    if (plan) {
      console.info(
        `[edit] broll video=${video.id} cuts=${broll.length} coverage=${plan.coverage_s}s/${plan.max_coverage_s}s skipped=${plan.skipped.map((s) => s.why).join(",") || "none"}`,
      );
    }
    // p4-b3 (QA SF2): b-roll was asked for but none made it in → the team looks (never final_qa).
    // Nothing asked for at all (no moments, no keywords) = a face-only reel by design: unchanged.
    // A scenes video places its own b-roll (a scene without a clip shows the face instead).
    const brollAsked = job.editPlan.broll_moments.length > 0 || job.brollKeywords.length > 0;
    const brollProblem: string | null =
      !plan || !brollAsked || broll.length > 0
        ? null
        : plan.protected === null
          ? BROLL_TEAM_REASONS.hook_cta_not_found
          : plan.cuts.length > 0
            ? BROLL_TEAM_REASONS.no_clips
            : BROLL_TEAM_REASONS.none_fit;

    enter("music");
    const bed = deps.music ? deps.music.pick(video.id) : await pickMusicBed(video.id, workDir, undefined, job.musicName);

    // p4-b2: loudness pass 1 (the same audio chain, measure only); pass 2 is in the final command.
    // Soft sounds where the picture or a card changes (scenes videos; none in the calm kit).
    // A failure only means a video without them.
    // A click for each follow / share button the pointer presses (only the scenes video draws them).
    const clicks = templateClicks ?? (scenesManifest ? ctaButtons(alignWords(job.displayText, transcript), job.cta, durationS).flatMap((g) => g.clicks.map((c) => c.at_s)) : []);
    // The seconds of picture after the voice that the scenes video already has (the end card), or 0.
    const cardS = scenesVideo?.tail_s ?? 0;
    const holdS = endHoldFor(cardS);
    const sfxFile = await makeSfx(scenesManifest, clicks, durationS + holdS, templateCues);

    enter("loudness");
    const measured = parseLoudnormJson(
      (await deps.ffmpeg(buildLoudnessMeasureArgs({ input: rawFile, musicPath: bed.file, durationS, sfxPath: sfxFile, musicGainDb: job.musicGainDb, holdS }), { timeoutS: EDIT.loudness_timeout_s })).stderr,
    );

    // Remotion captions layer (optional). Any failure or time-out falls back to the .ass captions:
    // the video is still made, and the manifest says which captions it has.
    let captionsRenderer: EditManifest["captions_renderer"] = "ass";
    let graphicsLayer: EditManifest["graphics_layer"] = null;
    let layerFile: string | null = null;
    // The animated layer draws the big_words look only; the other styles keep their .ass captions.
    if (!scenesVideo && job.captionRenderer === "remotion" && job.captionStyle === GRAPHICS_LAYER.base_style) {
      enter("graphics");
      try {
        const props = buildGraphicsLayerProps({ displayText: job.displayText, transcript, durationS, highlightColour: job.brandColour });
        const file = path.join(workDir, "captions-layer.webm");
        const render = deps.graphics ?? (async (p: GraphicsLayerProps, out: string) => (await import("@/lib/graphics-render")).renderGraphicsLayer(p, out));
        const done = await withTimeout(render(props, file), EDIT.graphics_timeout_s * 1000, "graphics layer");
        if ((await stat(file)).size === 0) throw new Error("the graphics layer file is empty");
        layerFile = file;
        captionsRenderer = "remotion";
        graphicsLayer = { frames: done.frames, render_s: done.render_s, top_y: props.band_top_y };
      } catch (error) {
        captionsRenderer = "ass_fallback";
        logAdminError("[edit] graphics layer failed; using the .ass captions", { videoId: video.id }, error);
      }
    }

    enter("ffmpeg");
    const finalFile = path.join(workDir, "final.mp4");
    const extras: EditExtras = {
      broll,
      music: { path: bed.file, ...(job.musicGainDb !== undefined ? { gain_db: job.musicGainDb } : {}) },
      loudness: measured,
      ai_label: job.aiLabel || video.ai_label,
      watermark: job.watermark || video.watermark,
      faststart: true,
      graphics_layer: layerFile && graphicsLayer ? { path: layerFile, top_y: graphicsLayer.top_y } : null,
      scenes_video: scenesVideo,
      sfx: sfxFile ? { path: sfxFile } : null,
    };
    const args = buildEditArgs({ input: rawFile, output: finalFile, captionsPath: captionsFile, fontsDir, durationS, extras });
    await deps.ffmpeg(args);
    if ((await stat(finalFile)).size === 0) throw new Error("ffmpeg wrote an empty file");

    enter("upload");
    uploadStarted = true;
    // p4-b3 (QA SF1): our own run-scoped object; the row points at it only after finishEdit below.
    await deps.files.upload(finalPath, new Uint8Array(await readFile(finalFile)), "video/mp4");
    deps.progress?.(100, "done");
    took.push(`upload=${Math.round((Date.now() - stageAt) / 100) / 10}s`);
    console.info(`[edit] timing video=${video.id} total=${Math.round((Date.now() - startedAt) / 1000)}s ${took.join(" ")}`);
    // p4-b1 (QA SF3): never final_qa while a requested extra (the AI label above all) is missing
    // from the command ffmpeg actually ran. The file is kept (final_path saved) for the team.
    const notApplied = notYetApplied(extras, args);
    // p5-a2: what was built, for Gate 4 (the same pages buildAss burned in, the cuts, the bed and its gain).
    const manifest: EditManifest = {
      version: 1,
      raw_duration_s: durationS,
      format: job.format,
      caption_style: job.captionStyle,
      captions: groupPages(alignWords(job.displayText, transcript), job.captionStyle),
      broll: broll.map((cut, i) => ({ start_s: cut.start_s, duration_s: cut.duration_s, clip: brollClips[i] })),
      protected: plan?.protected ?? null,
      music: { bed_id: bed.id, gain_db: job.musicGainDb ?? MUSIC.bed_gain_db, ...(job.musicGainDb !== undefined ? { chosen: true } : {}) },
      ai_label: extras.ai_label === true,
      watermark: extras.watermark === true,
      not_applied: notApplied,
      avoid_clips: job.avoidBrollClips,
      captions_renderer: scenesVideo ? "scenes" : captionsRenderer,
      graphics_layer: graphicsLayer,
      broll_credits: brollCredits,
      scenes_renderer: scenesRenderer,
      scenes: scenesManifest,
      ...(scenesManifest ? { scene_plan_by: planBy } : {}),
      scene_plan: scenesManifest ? drawnPlan : null,
      // A failed template keeps its plan, so a rebuild or "Pick new B-roll" still has the parts.
      ...(job.templatePlan ? { template_plan: templateDrawn ?? withoutRenew(job.templatePlan) } : {}),
      ...(scenesManifest ? { cta_clicks: clicks } : {}),
      ...(templateCues && templateCues.length > 0 ? { sfx_cues: templateCues } : {}),
      ...(cardS > 0 ? { end_card_s: cardS } : {}),
      revision: job.revision,
      revisions: job.revisions,
    };
    if (notApplied.length > 0 || brollProblem) {
      const reason = [notApplied.length > 0 ? missingExtrasMessage(notApplied) : null, brollProblem].filter(Boolean).join(" ");
      const saved = await deps.store.finishEdit(video.id, run, { status: "team_review", final_path: finalPath, error: reason, edit_manifest: manifest });
      if (!saved) return await superseded();
      promoted = true;
      return await afterPromotion("team_review", notApplied.length > 0 ? EXTRAS_TEAM_REASON : brollProblem, {
        status: "needs_team",
        finalPath,
        notApplied,
        reason,
      });
    }
    if (!(await deps.store.finishEdit(video.id, run, { status: "final_qa", final_path: finalPath, error: null, edit_manifest: manifest }))) {
      // Another run took over (our claim went stale): the row, the post and the other run's
      // file are not ours. Remove only our own run-scoped upload.
      return await superseded();
    }
    promoted = true;
    return await afterPromotion("final_qa", null, { status: "edited", finalPath, notApplied: [] });
  } catch (error) {
    const message = plainMessage(error, stage);
    logAdminError("[edit] failed", { videoId: video.id, stage }, error);
    // p5-a (QA SF1): defence in depth. afterPromotion never throws, but if anything did after the
    // promotion, the row already points at our file: never overwrite it or remove the file.
    if (promoted) return { status: "failed", error: message };
    // p4-b1 (QA SF2): record the failure only while THIS run still owns the claim. If another
    // run took over (and maybe finished: final_qa), its row, post and final file are not ours.
    // A failed music change keeps the finished video that was there.
    const owned = await deps.store.finishEdit(video.id, run, { status: "team_review", final_path: job.audioOnly?.fromPath ?? null, error: message });
    if (!owned) return superseded();
    // Never leave a half-written or unrecorded final in storage (only our own run-scoped object).
    if (uploadStarted) await removeOurFile();
    await deps.store.setPostStatusForVideo(video.id, "team_review", TEAM_EDIT_REASON);
    return { status: "failed", error: message };
  } finally {
    await Promise.allSettled(brollCleanups.map((cleanup) => cleanup()));
    await rm(workDir, { recursive: true, force: true });
  }
}
