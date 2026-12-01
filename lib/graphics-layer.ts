import { z } from "zod";
import {
  alignWords,
  CAPTION_LAYOUT,
  CAPTION_STYLES,
  captionBoxTop,
  DEFAULT_HIGHLIGHT_COLOUR,
  groupPages,
  NO_WORDS_HEARD,
} from "@/lib/captions";
import { PlainError } from "@/lib/plain-error";
import type { Transcript } from "@/lib/stt";

// Remotion graphics layer, step 1 (docs/REMOTION-PLAN.md): the DATA for a
// transparent animated-captions layer. Pure (no Remotion import), so it is unit
// tested and shared by the Remotion composition (remotion/) and, later, the
// Trigger.dev task that renders it.
//
// Captions use the same words, timings and pages as today's .ass captions
// (lib/captions.ts alignWords + groupPages, style big_words), so Gate 4/5 rules
// about where captions sit keep holding: the layer draws them in the same band,
// below the face zone, inside the safe margins.

export const GRAPHICS_LAYER = {
  width: CAPTION_LAYOUT.width,
  /** The full frame the layer is laid over. */
  frame_height: CAPTION_LAYOUT.height,
  /**
   * Speed: the layer is only the caption BAND, not the whole 1920 px frame (about 5x fewer pixels
   * to draw and encode). It starts at the face zone's bottom (captions never go higher) and ends
   * just below the lowest caption pixel; FFmpeg lays it at y = band.top.
   */
  band: { top: CAPTION_LAYOUT.face_zone.bottom, height: 360 },
  fps: 30,
  /** The style whose pages, font and size the animated layer reuses. */
  base_style: "big_words",
  /** How long the active word "pops" (grows then settles), seconds. */
  pop_s: 0.16,
  /** How much bigger the word is at the top of the pop. */
  pop_scale: 1.12,
  /** Each page fades in and out over this long, seconds. */
  page_fade_s: 0.12,
} as const;

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

const layerWord = z.object({ text: z.string().min(1), start_s: z.number().min(0), end_s: z.number().min(0) });

export const graphicsLayerPropsSchema = z.object({
  width: z.literal(GRAPHICS_LAYER.width),
  /** The layer's own height (the band), even, so the video encoder accepts it. */
  height: z.number().int().positive().max(GRAPHICS_LAYER.frame_height).refine((h) => h % 2 === 0, "even"),
  /** Where the band sits on the full frame (FFmpeg overlay y). */
  band_top_y: z.number().int().min(0),
  fps: z.literal(GRAPHICS_LAYER.fps),
  duration_s: z.number().positive().max(600),
  highlight_colour: hex,
  text_colour: hex,
  outline_colour: hex,
  font_family: z.string().min(1),
  font_file: z.string().regex(/^[A-Za-z0-9_-]+\.ttf$/),
  font_size: z.number().positive(),
  line_height: z.number().positive(),
  outline_px: z.number().min(0),
  shadow_px: z.number().min(0),
  uppercase: z.boolean(),
  /** Pixels from the top of the FULL frame to the bottom of the caption text. */
  text_bottom_y: z.number().positive(),
  side_margin_px: z.number().min(0),
  pop_s: z.number().positive(),
  pop_scale: z.number().min(1),
  page_fade_s: z.number().min(0),
  pages: z.array(
    z.object({
      start_s: z.number().min(0),
      end_s: z.number().min(0),
      scale: z.number().positive(),
      lines: z.array(z.array(layerWord).min(1)).min(1),
    }),
  ),
});

export type GraphicsLayerProps = z.infer<typeof graphicsLayerPropsSchema>;

export type GraphicsLayerInput = {
  displayText: string;
  transcript: Transcript;
  /** The edited video's length (the layer has exactly this length). */
  durationS: number;
  /** The brand colour for the word being said; invalid or missing → the default yellow. */
  highlightColour?: string | null;
};

/** Builds the layer's props: same pages and timings as the .ass captions, same band on screen. */
export function buildGraphicsLayerProps(input: GraphicsLayerInput): GraphicsLayerProps {
  const style = CAPTION_STYLES[GRAPHICS_LAYER.base_style];
  const words = alignWords(input.displayText, input.transcript);
  if (words.length === 0) throw new PlainError(NO_WORDS_HEARD);
  const pages = groupPages(words, GRAPHICS_LAYER.base_style);
  const highlight = input.highlightColour && /^#[0-9A-Fa-f]{6}$/.test(input.highlightColour) ? input.highlightColour : DEFAULT_HIGHLIGHT_COLOUR;
  // captionBoxTop(style, 0) = text bottom − (outline + shadow); add them back for the text's own bottom.
  const textBottom = captionBoxTop(GRAPHICS_LAYER.base_style, 0) + style.outline + style.shadow;
  return graphicsLayerPropsSchema.parse({
    width: GRAPHICS_LAYER.width,
    height: GRAPHICS_LAYER.band.height,
    band_top_y: GRAPHICS_LAYER.band.top,
    fps: GRAPHICS_LAYER.fps,
    duration_s: Math.round(input.durationS * 1000) / 1000,
    highlight_colour: highlight.toUpperCase(),
    text_colour: style.primary,
    outline_colour: style.outline_colour,
    font_family: style.font,
    font_file: style.font_file,
    font_size: style.size,
    line_height: style.line_height,
    outline_px: style.outline,
    shadow_px: style.shadow,
    uppercase: style.uppercase,
    text_bottom_y: textBottom,
    side_margin_px: CAPTION_LAYOUT.safe.left,
    pop_s: GRAPHICS_LAYER.pop_s,
    pop_scale: GRAPHICS_LAYER.pop_scale,
    page_fade_s: GRAPHICS_LAYER.page_fade_s,
    pages: pages.map((page) => ({
      start_s: page.start_s,
      end_s: page.end_s,
      scale: page.scale,
      lines: page.lines.map((line) => line.map((w) => ({ text: w.text, start_s: w.start_s, end_s: w.end_s }))),
    })),
  });
}

/** Pixels from the bottom of the BAND to the bottom of the caption text (the composition's CSS bottom). */
export function textBottomInBand(props: Pick<GraphicsLayerProps, "band_top_y" | "height" | "text_bottom_y">): number {
  return props.band_top_y + props.height - props.text_bottom_y;
}

/** The layer's length in frames (Remotion's durationInFrames), never 0. */
export function layerFrames(props: Pick<GraphicsLayerProps, "duration_s" | "fps">): number {
  return Math.max(1, Math.ceil(props.duration_s * props.fps));
}

/** The page on screen at time t (seconds), or null between pages. */
export function pageAt(props: Pick<GraphicsLayerProps, "pages">, t: number): GraphicsLayerProps["pages"][number] | null {
  return props.pages.find((p) => t >= p.start_s && t < p.end_s) ?? null;
}

/**
 * The size of a word at time t: 1 when not being said; while being said it grows to pop_scale
 * over the first half of pop_s and settles back to 1 by pop_s (a quick "pop").
 */
export function wordScale(word: { start_s: number }, t: number, props: Pick<GraphicsLayerProps, "pop_s" | "pop_scale">): number {
  const since = t - word.start_s;
  if (since < 0 || since >= props.pop_s) return 1;
  const half = props.pop_s / 2;
  const k = since < half ? since / half : 1 - (since - half) / half;
  return 1 + (props.pop_scale - 1) * k;
}

/** Page opacity at time t: fades in after start_s and out before end_s. */
export function pageOpacity(page: { start_s: number; end_s: number }, t: number, fadeS: number): number {
  if (t < page.start_s || t >= page.end_s) return 0;
  if (fadeS <= 0) return 1;
  return Math.max(0, Math.min(1, (t - page.start_s) / fadeS, (page.end_s - t) / fadeS));
}
