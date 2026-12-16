import { z } from "zod";
import { HEX_COLOUR, normaliseHex } from "@/lib/templates";

// Studio Pop backgrounds (owner, 16 Dec 2026: "jo options tum ny btay hain bna do"). Studio Pop
// cuts the speaker out, so anything can stand behind them. The client or the team picks one with
// the template; the next videos use it. Text on top turns light or dark by itself so it stays easy
// to read, and the brand colour is moved lighter or darker when it would vanish into the background.
// Used by the pickers (app), the edit (worker) and remotion/studio/StudioReel.tsx (drawing).

export const BACKGROUND_KINDS = ["studio", "solid", "gradient", "moving", "pattern", "blur", "room", "photo"] as const;
export type BackgroundKind = (typeof BACKGROUND_KINDS)[number];
export const BACKGROUND_PATTERNS = ["dots", "grid", "lines"] as const;
export type BackgroundPattern = (typeof BACKGROUND_PATTERNS)[number];

/** Plain words for the pickers. */
export const BACKGROUND_ABOUT: Record<BackgroundKind, { name: string; about: string }> = {
  studio: { name: "Studio light", about: "A soft light behind you, brighter in the middle, like a real studio." },
  solid: { name: "Plain colour", about: "One clean colour behind you." },
  gradient: { name: "Gradient", about: "Your colour from light at the top to deep at the bottom." },
  moving: { name: "Moving colour", about: "A gradient that slowly drifts and glows." },
  pattern: { name: "Pattern", about: "Soft dots, a grid or lines on your colour." },
  blur: { name: "Blurred room", about: "Your own room, soft and out of focus, so you stand out." },
  room: { name: "Your room", about: "Your own room as it is; the words sit between it and you." },
  photo: { name: "Your photo", about: "A photo you upload, like your office or shop." },
};
export const PATTERN_NAMES: Record<BackgroundPattern, string> = { dots: "Dots", grid: "Grid", lines: "Lines" };

/** Kinds that are drawn from a colour (the others show a picture). */
export const COLOUR_BACKGROUNDS: readonly BackgroundKind[] = ["studio", "solid", "gradient", "moving", "pattern"];

/** A background photo in the PRIVATE videos bucket: backgrounds/<brand id or "uploads">/<id>.<ext>. */
export const BACKGROUND_PHOTO_PATH = /^backgrounds\/[A-Za-z0-9-]{1,64}\/[A-Za-z0-9-]{1,64}\.(jpg|png|webp)$/;
export const BACKGROUND_PHOTO_TYPES: Record<string, "jpg" | "png" | "webp"> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const BACKGROUND_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** The answer of a "give me an upload link for the photo" action (lib/background-photo.ts). */
export type PhotoLinkResult = { ok: true; path: string; url: string } | { ok: false; message: string };
export type PhotoLinkAction = (input: { type: string; size: number }) => Promise<PhotoLinkResult>;

export const studioBackgroundSchema = z
  .object({
    kind: z.enum(BACKGROUND_KINDS),
    /** #RRGGBB; null = the brand colour (studio: the soft grey studio). */
    colour: z.string().regex(HEX_COLOUR).nullable().default(null),
    pattern: z.enum(BACKGROUND_PATTERNS).default("dots"),
    photo: z.string().regex(BACKGROUND_PHOTO_PATH).nullable().default(null),
  })
  .refine((b) => b.kind !== "photo" || b.photo !== null, { message: "Upload a photo first." });
export type StudioBackground = z.output<typeof studioBackgroundSchema>;

/** No choice saved: the soft grey studio (the look before backgrounds existed). */
export const DEFAULT_BACKGROUND: StudioBackground = { kind: "studio", colour: null, pattern: "dots", photo: null };

/** A saved value (jsonb or JSON text) as a background, or null when there is none or it is broken. */
export function parseBackground(value: unknown): StudioBackground | null {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (raw === null || raw === undefined) return null;
  const parsed = studioBackgroundSchema.safeParse(raw);
  if (!parsed.success) return null;
  return { ...parsed.data, colour: normaliseHex(parsed.data.colour) };
}

export const BAD_BACKGROUND = "That background could not be saved. Pick it again.";

/**
 * The form's hidden `background` field: "" = none (the default studio), a JSON background, or
 * "bad". `photoFolder`: a photo must live in this folder (the client's own brand, or the upload's).
 */
export function backgroundFromForm(value: FormDataEntryValue | null, photoFolder: string): StudioBackground | null | "bad" {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return "bad";
  const background = parseBackground(value);
  if (!background) return "bad";
  if (background.kind !== "photo") return { ...background, photo: null };
  return background.photo?.startsWith(`backgrounds/${photoFolder}/`) ? background : "bad";
}

// ---------------------------------------------------------------------------
// Colour maths (WCAG relative luminance and contrast)
// ---------------------------------------------------------------------------

const channels = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** a → b by t (0..1), as #rrggbb. */
export function mix(a: string, b: string, t: number): string {
  const x = channels(a);
  const y = channels(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** Dark enough that white text reads better than near-black text. */
export const isDark = (hex: string): boolean => contrast(hex, "#ffffff") >= contrast(hex, "#111114");

/** The soft grey studio of the reference sample (no colour chosen). */
export const GREY_STUDIO = { centre: "#fbfbfc", mid: "#efeff2", edge: "#dedee3" } as const;

export type BackgroundLook = {
  kind: BackgroundKind;
  /** The colour the background is mostly made of (a guess for pictures: they are treated as dark). */
  base: string;
  /** For colour kinds: centre / middle / edge (studio) or top / middle / bottom (gradients). */
  stops: [string, string, string];
  /** White text with a soft shadow (dark colours and every picture), else near-black text. */
  lightText: boolean;
  /** The brand colour to draw with: moved lighter or darker when it would vanish into the background. */
  accent: string;
  /** The colour the soft floor under the speaker fades into, or null (pictures: no floor). */
  floor: string | null;
  pattern: BackgroundPattern;
  /** Storage path of the photo (kind "photo"). */
  photo: string | null;
};

/** Below this the brand colour is hard to see on the background (1 = the same colour). */
export const ACCENT_MIN_CONTRAST = 1.7;

/** Everything the drawing needs, worked out once per video. `accent` = the brand colour of the video. */
export function backgroundLook(background: StudioBackground | null | undefined, accent: string): BackgroundLook {
  const bg = background ?? DEFAULT_BACKGROUND;
  const pictures = bg.kind === "blur" || bg.kind === "room" || bg.kind === "photo";
  const colour = bg.colour ?? accent;
  let stops: [string, string, string];
  if (bg.kind === "studio" && !bg.colour) stops = [GREY_STUDIO.centre, GREY_STUDIO.mid, GREY_STUDIO.edge];
  else if (bg.kind === "studio") {
    // A light colour: a pale wash of it with a bright centre. A dark one: a spotlight on it.
    stops = isDark(colour) ? [mix(colour, "#ffffff", 0.22), colour, mix(colour, "#000000", 0.45)] : [mix(colour, "#ffffff", 0.7), mix(colour, "#ffffff", 0.45), mix(colour, "#000000", 0.08)];
  } else if (bg.kind === "gradient" || bg.kind === "moving") stops = [mix(colour, "#ffffff", 0.28), colour, mix(colour, "#000000", 0.38)];
  else stops = [colour, colour, colour];
  const base = pictures ? "#3a3a40" : stops[1];
  const lightText = pictures || isDark(base);
  // The brand colour must still show on the background (e.g. a red brand on a red background).
  // Two tries, a pale and a deep version of it. The colour is also drawn on the white pills and
  // cards, so the winner is the one that stands out best on BOTH the background and white.
  let drawAccent = accent;
  if (!pictures && contrast(accent, base) < ACCENT_MIN_CONTRAST) {
    const score = (c: string) => Math.min(contrast(c, base), contrast(c, "#ffffff"));
    const tries = [mix(accent, "#ffffff", 0.72), mix(accent, "#000000", 0.55)];
    drawAccent = tries.reduce((best, c) => (score(c) > score(best) ? c : best));
  }
  return {
    kind: bg.kind,
    base,
    stops,
    lightText,
    accent: drawAccent,
    floor: pictures ? null : bg.kind === "studio" ? stops[2] : bg.kind === "gradient" || bg.kind === "moving" ? stops[2] : stops[1],
    pattern: bg.pattern,
    photo: bg.kind === "photo" ? bg.photo : null,
  };
}
