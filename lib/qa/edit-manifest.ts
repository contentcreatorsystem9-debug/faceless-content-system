import { z } from "zod";
import { CAPTION_STYLE_NAMES } from "@/lib/captions";
import { SFX_KINDS } from "@/lib/sfx";
import { scenePlanSchema } from "@/lib/scene-revision";
import { SCENE_TYPES, type SceneType } from "@/lib/style-kits";
import { templatePlanSchema } from "@/lib/template-edit";

// videos.edit_manifest (p5-a2): what the editor (lib/edit-flow.ts) actually built, saved with the
// final file. Gate 4 (lib/qa/technical-gate.ts) checks the edit against it: caption pages and word
// timings (vs the speech-to-text words), b-roll cuts and the protected hook/CTA, the music bed and
// its gain (the stem check re-runs the same chain), label and watermark. Server only.

const word = z.object({
  text: z.string(),
  start_s: z.number(),
  end_s: z.number(),
  source: z.enum(["matched", "substituted", "merged", "split", "interpolated", "shared"]),
  stt_indexes: z.array(z.number().int().min(0)),
});

export const editManifestSchema = z.object({
  version: z.literal(1),
  /** The raw render's length (ffprobe), seconds. */
  raw_duration_s: z.number().positive(),
  format: z.enum(["talking", "story"]),
  caption_style: z.enum(CAPTION_STYLE_NAMES),
  /** The caption pages burned in (lib/captions.ts groupPages), each ≤ 2 lines. */
  captions: z.array(z.object({ start_s: z.number(), end_s: z.number(), scale: z.number(), lines: z.array(z.array(word)) })),
  /** b-roll cut-ins in the video (clip = the provider's clip id). */
  broll: z.array(z.object({ start_s: z.number(), duration_s: z.number(), clip: z.string() })),
  /** The face stays on until hook_end_s and from cta_start_s (lib/broll.ts planBroll), or null. */
  protected: z.object({ hook_end_s: z.number(), cta_start_s: z.number() }).nullable(),
  /** The music bed (lib/music.ts) and its gain before ducking, or null for no music. */
  /** chosen: the team picked the volume, so a rebuild keeps it. */
  music: z.object({ bed_id: z.string(), gain_db: z.number(), chosen: z.boolean().optional() }).nullable(),
  ai_label: z.boolean(),
  watermark: z.boolean(),
  /** Requested extras missing from the real ffmpeg argv (lib/edit.ts notYetApplied). */
  not_applied: z.array(z.string()),
  /** p5-b2: b-roll clips Gate 5 rejected (never used again in this video's edits). Older manifests: none. */
  avoid_clips: z.array(z.string()).default([]),
  /**
   * Who drew the captions: "ass" (libass), "remotion" (the animated graphics layer), or
   * "ass_fallback" (Remotion was asked for but failed, so the .ass captions were used), or
   * "scenes" (drawn inside the scenes video). Older: "ass".
   */
  captions_renderer: z.enum(["ass", "remotion", "ass_fallback", "scenes"]).default("ass"),
  /** The Remotion layer's render time and size, or null. */
  graphics_layer: z.object({ frames: z.number().int().positive(), render_s: z.number().min(0), top_y: z.number() }).nullable().default(null),
  /** Audit fix 22: credit for each stock clip used (Pexels). Older manifests: none. */
  broll_credits: z
    .array(
      z.object({
        clip: z.string(),
        provider: z.enum(["Pexels", "Pixabay"]),
        video_url: z.string(),
        author: z.string().nullable(),
        author_url: z.string().nullable(),
      }),
    )
    .default([]),
  /**
   * Scenes video (VIDEO_SCENES=remotion): "remotion" = the whole picture was drawn by Remotion from
   * `scenes`; "fallback" = asked for but it failed, so the plain edit was made; "none" = not asked
   * for or the script has no usable beats. Older manifests: "none".
   */
  scenes_renderer: z.enum(["none", "remotion", "fallback"]).default("none"),
  /** Who chose the scenes: "ai" = the scene director, "script" = the beats saved with the script. */
  scene_plan_by: z.enum(["ai", "script"]).optional(),
  /** The scene plan as drawn, so a re-edit changes only what the team asked for (lib/scene-revision.ts). */
  scene_plan: scenePlanSchema.nullable().optional(),
  /**
   * A video drawn on the client's template (lib/template-edit.ts): the parts and the clip or photo
   * the admin chose for each (the B-roll pick). A rebuild or re-edit draws the same again.
   */
  template_plan: templatePlanSchema.nullable().optional(),
  /** When the pointer presses a follow / share button, so a music-only remix keeps the click sounds. */
  cta_clicks: z.array(z.number()).optional(),
  /** A template's own sounds (Studio Pop, 17 Dec 2026), so a music-only remix keeps them. */
  sfx_cues: z.array(z.object({ at_s: z.number().min(0), kind: z.enum(SFX_KINDS) })).optional(),
  /** Seconds of the closing brand card after the voice (template videos, 11 Dec 2026); none = the end hold. */
  end_card_s: z.number().min(0).optional(),
  /** How many team re-edits this video has had, and what each one asked. */
  revision: z.number().int().min(0).optional(),
  revisions: z.array(z.object({ comment: z.string(), summary: z.string(), by: z.string(), at: z.string() })).optional(),
  /** The scenes in the video, in order (clips = stock clip ids shown in that scene), or null. */
  scenes: z
    .array(z.object({ type: z.enum(SCENE_TYPES), start_s: z.number(), end_s: z.number(), clips: z.array(z.string()) }))
    .nullable()
    .default(null),
});

export type EditManifest = z.infer<typeof editManifestSchema>;

/** The scene on screen at `t` seconds, or null (a plain edit, or between scenes). */
export function sceneAt(manifest: EditManifest, t: number): SceneType | null {
  const scenes = manifest.scenes ?? [];
  // The very last frame sits at the end time: it belongs to the last scene.
  return (scenes.find((s) => t >= s.start_s && t < s.end_s) ?? (scenes.length > 0 && t >= scenes[scenes.length - 1].end_s ? scenes[scenes.length - 1] : null))?.type ?? null;
}

/**
 * Every stretch of the video that shows a stock clip: the plain edit's b-roll cut-ins plus the
 * scenes that show b-roll (split, circle, before/after). Gate 5 samples a frame in each and,
 * when a clip shows stray text, knows which clip to avoid on the re-edit.
 */
export function stockWindows(manifest: EditManifest): { start_s: number; duration_s: number; clip: string }[] {
  const fromScenes = (manifest.scenes ?? []).flatMap((s) =>
    s.clips.length > 0 ? [{ start_s: s.start_s, duration_s: Math.max(0, s.end_s - s.start_s), clip: s.clips[0] }] : [],
  );
  return [...manifest.broll, ...fromScenes].sort((a, b) => a.start_s - b.start_s);
}
