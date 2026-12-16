import { z } from "zod";
import { RETENTION, UPLOAD_EDIT } from "@/lib/qa/config";
import { transcriptSchema } from "@/lib/stt";
import { HEX_COLOUR, TEMPLATE_IDS } from "@/lib/templates";
import { studioBackgroundSchema } from "@/lib/studio-background";

// Upload & Edit (owner, 3 Dec 2026): the team uploads a recording of a person talking and downloads
// it edited. It is the team's own tool: no client, no plan slot, no QA gates, no database rows. One
// small JSON file per upload in the PRIVATE videos bucket says where it stands. Pure helpers here.

/** The folder name uploads use where a client video would have its brand id. Not a real brand. */
export const UPLOAD_BRAND = "00000000-0000-4000-8000-000000000001";

export const UPLOAD_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv"] as const;

export const UPLOAD_STATUSES = ["uploading", "queued", "preparing", "editing", "ready", "failed"] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

export const uploadMetaSchema = z.object({
  version: z.literal(1),
  id: z.string().uuid(),
  title: z.string().min(1).max(120),
  created_at: z.string(),
  status: z.enum(UPLOAD_STATUSES),
  /** The file as uploaded (assets bucket). */
  source_path: z.string(),
  /** The 1080x1920 copy the editor works on, and the finished video (videos bucket). */
  raw_path: z.string().nullable().default(null),
  final_path: z.string().nullable().default(null),
  transcript: transcriptSchema.nullable().default(null),
  display_text: z.string().nullable().default(null),
  edit_manifest: z.unknown().nullable().default(null),
  error: z.string().nullable().default(null),
  /** The edit run that holds this upload, and since when. */
  run: z.string().nullable().default(null),
  claimed_at: z.string().nullable().default(null),
  /** The look the team chose (owner, 11 Dec 2026): one of the 9 templates, or null = the old style. */
  template: z.enum(TEMPLATE_IDS).nullable().default(null),
  /** Name and role on a template's name tag and end card (both optional). */
  person_name: z.string().trim().max(80).nullable().default(null),
  person_role: z.string().trim().max(60).nullable().default(null),
  /** The colour in place of the template's accent (#RRGGBB); null = the template's own colours. */
  colour: z.string().regex(HEX_COLOUR).nullable().catch(null).default(null),
  /** Studio Pop: what stands behind the cut-out speaker (16 Dec 2026); null = the soft grey studio. */
  background: studioBackgroundSchema.nullable().catch(null).default(null),
});

export type UploadMeta = z.infer<typeof uploadMetaSchema>;

export const metaPath = (id: string) => `uploads/${id}.json`;
export const sourcePath = (id: string, extension: string) => `uploads-src/${id}.${extension}`;
export const uploadRawPath = (id: string) => `raw/${UPLOAD_BRAND}/${id}.mp4`;

export function extensionOf(fileName: string): (typeof UPLOAD_EXTENSIONS)[number] | null {
  const extension = fileName.toLowerCase().split(".").pop() ?? "";
  return (UPLOAD_EXTENSIONS as readonly string[]).includes(extension) ? (extension as (typeof UPLOAD_EXTENSIONS)[number]) : null;
}

/** A safe file name for the download button. */
export function downloadName(title: string): string {
  const plain = title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${plain || "video"}.mp4`;
}

/** Whole days before the upload deletes itself (0 = today). */
export function daysLeft(createdAt: string, now: number = Date.now()): number {
  const end = Date.parse(createdAt) + RETENTION.upload_days * 86_400_000;
  return Math.max(0, Math.ceil((end - now) / 86_400_000));
}

export const isExpired = (createdAt: string, now: number = Date.now()) => now - Date.parse(createdAt) >= RETENTION.upload_days * 86_400_000;

/** The start of the note on an upload the team cancelled. */
export const CANCELLED = "Cancelled";
export const isCancelled = (meta: Pick<UploadMeta, "status" | "error">) => (meta.status === "ready" || meta.status === "failed") && Boolean(meta.error?.startsWith(CANCELLED));

/** Is an edit working on it right now? (An old claim means the worker stopped.) */
export function isBusy(meta: Pick<UploadMeta, "status" | "claimed_at">, now: number = Date.now()): boolean {
  if (meta.status !== "preparing" && meta.status !== "editing") return false;
  const since = meta.claimed_at ? Date.parse(meta.claimed_at) : 0;
  return now - since < UPLOAD_EDIT.task_max_duration_s * 1000;
}

/** The copy the editor works on: upright, 1080x1920 (centre crop), 30 fps, high quality. Nothing is cut. */
export function convertArgs(input: string, output: string): string[] {
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-i", input,
    "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", String(UPLOAD_EDIT.crf),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    output,
  ];
}
