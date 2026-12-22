// The 9 video templates (owner, 6 Dec 2026): any client may pick any of them (niche does not lock a
// template, see the memory note "video templates direction"); the client's logo and colours go on top
// later. A template is a LOOK: colours, fonts, caption style, icon style, how scenes change, a frame
// (film grain, ticker, letterbox...) and, above all, which SPLIT SHAPES its split scenes use. One
// video never shows the same split twice in a row: the shapes take turns in the template's order.
//
// Pure data and pure functions: the Remotion composition (remotion/templates/TemplateReel.tsx) and
// the preview script (npm run templates:preview) both read this file. Nothing here touches the
// production edit yet (lib/style-kits.ts still drives real edits until the template picker lands).

/** Screen size of every template (9:16). */
export const TEMPLATE_W = 1080;
export const TEMPLATE_H = 1920;
export const TEMPLATE_FPS = 30;

/** Where the speaker's head is on the full 1080x1920 face picture (HeyGen twins sit like this). */
export const HEAD = { x: 540, y: 720 } as const;

/**
 * Where a face really is on the 1080x1920 face picture (the video covering the screen): its centre
 * and its height in pixels, measured on a few frames by lib/face-find.ts (owner, 11 Dec 2026: "the
 * circle is small and the face does not come in whole").
 */
export type FaceFit = { x: number; y: number; size: number };
/** The team's own nudge from the re-edit box: face moved by x / y pixels (right / down) and zoomed. */
export type FaceAdjust = { x: number; y: number; zoom: number };
export type FacePlacement = {
  fit?: FaceFit | null;
  adjust?: FaceAdjust | null;
};

/**
 * The face the templates were designed on: Sir's demo, measured with lib/face-find.ts on 7 frames
 * (11 Dec 2026, median). A video whose face sits like this looks exactly as before.
 */
export const FACE_REF: FaceFit = { x: 527, y: 750, size: 356 };
/** How far a measured face may change the picture's size (a wrong reading cannot blow it up). */
const FIT_ZOOM = { min: 0.5, max: 2.5 } as const;
/** The re-edit box's limits (lib/template-edit.ts faceAdjustSchema uses the same numbers). */
export const FACE_ADJUST = {
  step: 40,
  max: 400,
  zoom_step: 0.1,
  zoom_min: 0.6,
  zoom_max: 1.8,
} as const;

// No "side by side" (picture left, face right): the owner does not want that split (6 Dec 2026).
export const SPLIT_SHAPES = [
  "diagonal", // corner to corner: a steep slanted line, picture above, face below
  "slant", // a gentle slanted line across the middle
  "corner_window", // picture full screen, the face in a rounded window in a corner
  "corner_circle", // picture full screen, the face in a circle in a corner
  "three_parts", // picture, face, picture (three bands)
  "v_shape", // picture above a V-shaped edge, face in the V
  "slanted_band", // face full screen, the picture in a slanted band across the chest
] as const;
export type SplitShape = (typeof SPLIT_SHAPES)[number];

export type Point = readonly [number, number];

/** One region of a split: what shows there and its outline on the 1080x1920 screen. */
export type SplitRegion =
  | { show: "broll" | "broll2"; clip: string; box: { x: number; y: number; w: number; h: number } }
  | { show: "face"; clip: string; head: { x: number; y: number; scale: number } };

export type SplitGeometry = {
  regions: SplitRegion[];
  /** Lines drawn along the edges (seams), in screen pixels. */
  seams: Point[][];
  /** A drawn outline (window / circle border). */
  outline?: { kind: "rect"; x: number; y: number; w: number; h: number; r: number } | { kind: "circle"; cx: number; cy: number; r: number };
  /** Where the scene's icon and keyword go (a free spot that does not cover the face). */
  icon: { x: number; y: number };
  /** Middle of the caption lines (clear of the face). */
  captionY: number;
  /** How tall the icon + giant word + keyword stack may be at `icon` (the icon is dropped first). */
  room: number;
  /** Full-screen picture shapes want a tall clip; band shapes want a wide one. */
  wants: "tall" | "wide";
};

const poly = (points: Point[]) => `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(", ")})`;
const W = TEMPLATE_W;
const H = TEMPLATE_H;

/** The shapes, drawn once. Heads are placed where the face region has the most room. */
export const SPLIT_GEOMETRY: Record<SplitShape, SplitGeometry> = {
  diagonal: {
    regions: [
      { show: "broll", clip: poly([[0, 0], [W, 0], [W, 430], [0, 1290]]), box: { x: 0, y: 0, w: W, h: 1290 } },
      { show: "face", clip: poly([[0, 1290], [W, 430], [W, H], [0, H]]), head: { x: 540, y: 1150, scale: 1 } },
    ],
    seams: [[[0, 1290], [W, 430]]],
    icon: { x: 250, y: 520 },
    captionY: 1660,
    room: 700,
    wants: "wide",
  },
  slant: {
    regions: [
      { show: "broll", clip: poly([[0, 0], [W, 0], [W, 880], [0, 1010]]), box: { x: 0, y: 0, w: W, h: 1010 } },
      { show: "face", clip: poly([[0, 1010], [W, 880], [W, H], [0, H]]), head: { x: 540, y: 1250, scale: 1 } },
    ],
    seams: [[[0, 1010], [W, 880]]],
    icon: { x: 540, y: 500 },
    captionY: 1690,
    room: 780,
    wants: "wide",
  },
  corner_window: {
    regions: [
      { show: "broll", clip: "none", box: { x: 0, y: 0, w: W, h: H } },
      { show: "face", clip: "inset(360px 60px 980px 560px round 40px)", head: { x: 790, y: 650, scale: 0.6 } },
    ],
    seams: [],
    outline: { kind: "rect", x: 560, y: 360, w: 460, h: 580, r: 40 },
    icon: { x: 270, y: 560 },
    captionY: 1600,
    room: 700,
    wants: "tall",
  },
  corner_circle: {
    regions: [
      { show: "broll", clip: "none", box: { x: 0, y: 0, w: W, h: H } },
      { show: "face", clip: "circle(215px at 300px 1150px)", head: { x: 300, y: 1170, scale: 0.55 } },
    ],
    seams: [],
    outline: { kind: "circle", cx: 300, cy: 1150, r: 215 },
    icon: { x: 790, y: 560 },
    captionY: 1600,
    room: 800,
    wants: "tall",
  },
  three_parts: {
    regions: [
      { show: "broll", clip: poly([[0, 0], [W, 0], [W, 610], [0, 680]]), box: { x: 0, y: 0, w: W, h: 680 } },
      { show: "face", clip: poly([[0, 680], [W, 610], [W, 1250], [0, 1320]]), head: { x: 540, y: 980, scale: 1 } },
      { show: "broll2", clip: poly([[0, 1320], [W, 1250], [W, H], [0, H]]), box: { x: 0, y: 1250, w: W, h: H - 1250 } },
    ],
    seams: [[[0, 680], [W, 610]], [[0, 1320], [W, 1250]]],
    icon: { x: 540, y: 320 },
    captionY: 1600,
    room: 560,
    wants: "wide",
  },
  v_shape: {
    regions: [
      { show: "broll", clip: poly([[0, 0], [W, 0], [W, 760], [540, 1110], [0, 760]]), box: { x: 0, y: 0, w: W, h: 1110 } },
      { show: "face", clip: poly([[0, 760], [540, 1110], [W, 760], [W, H], [0, H]]), head: { x: 540, y: 1400, scale: 1 } },
    ],
    seams: [[[0, 760], [540, 1110], [W, 760]]],
    icon: { x: 540, y: 440 },
    captionY: 1730,
    room: 700,
    wants: "wide",
  },
  slanted_band: {
    regions: [
      { show: "face", clip: "none", head: { x: 540, y: 720, scale: 1 } },
      { show: "broll", clip: poly([[0, 1090], [W, 940], [W, 1390], [0, 1540]]), box: { x: 0, y: 940, w: W, h: 600 } },
    ],
    seams: [[[0, 1090], [W, 940]], [[0, 1540], [W, 1390]]],
    icon: { x: 540, y: 250 },
    captionY: 1720,
    room: 420,
    wants: "wide",
  },
};

export const TEMPLATE_IDS = [
  "neon_documentary",
  "bold_pop",
  "clean_minimal",
  "corporate_pro",
  "luxury_gold",
  "breaking_news",
  "notebook",
  "split_story",
  "podcast_clip",
  "studio_pop",
  "black_studio",
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** True for one of the templates (brands.video_template may be null or an old value). */
export function isTemplateId(value: unknown): value is TemplateId {
  return typeof value === "string" && (TEMPLATE_IDS as readonly string[]).includes(value);
}

/** A brand colour as the pickers and the database keep it: #RRGGBB. */
export const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;
export function isHexColour(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOUR.test(value);
}
/** "#abc", "abc", " #AABBCC " → "#AABBCC"; anything else → null. */
export function normaliseHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let v = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(v)) v = v.split("").map((c) => c + c).join("");
  return /^[0-9a-fA-F]{6}$/.test(v) ? `#${v.toUpperCase()}` : null;
}

/** A colour from a form: "" or missing = none (the template's colours); a bad code = "bad". */
export function colourFromForm(value: FormDataEntryValue | null): string | null | "bad" {
  if (value === null || (typeof value === "string" && value.trim() === "")) return null;
  return normaliseHex(value) ?? "bad";
}
export const BAD_COLOUR = "That colour code is not right. Use # and 6 letters or numbers, like #1F6FEB.";

/** The colour swatches in the pickers (owner, 11 Dec 2026); any other colour can be typed as hex. */
export const COLOUR_PRESETS = [
  { name: "Gold", hex: "#D4AF37" },
  { name: "Yellow", hex: "#FFD400" },
  { name: "Orange", hex: "#FF7A00" },
  { name: "Red", hex: "#E10600" },
  { name: "Pink", hex: "#FF3D8B" },
  { name: "Purple", hex: "#8B5CF6" },
  { name: "Blue", hex: "#1F6FEB" },
  { name: "Sky", hex: "#3DA9FF" },
  { name: "Teal", hex: "#00C2A8" },
  { name: "Green", hex: "#22C55E" },
] as const;

/** True for a light colour (dark text on it reads better). */
export function isLightColour(hex: string): boolean {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

/**
 * The template in the brand's own colour (owner, 11 Dec 2026): the colour replaces the accent
 * (seams, icons, the spoken word, boxes, buttons) and text on it turns dark or light to stay readable.
 * No colour (or a bad one) = the template exactly as designed.
 */
export function withColour(template: VideoTemplate, colour: string | null | undefined): VideoTemplate {
  const hex = normaliseHex(colour);
  if (!hex) return template;
  return { ...template, colours: { ...template.colours, accent: hex, onAccent: isLightColour(hex) ? "#111111" : "#FFFFFF" } };
}

export type CaptionLook = "serif_chip" | "neon_glow" | "sticker" | "clean" | "box" | "gold_serif" | "news" | "marker" | "bubble" | "big_center";
export type IconLook = "neon" | "sticker" | "line" | "gold" | "doodle";
export type KeywordLook = "red_box" | "neon_box" | "sticker" | "underline" | "box" | "gold" | "news" | "marker" | "tag";
export type TransitionLook = "cut" | "flash" | "swipe" | "fade" | "glitch" | "slide";
export type FrameLook = "film" | "synth" | "none" | "letterbox" | "ticker" | "paper" | "waveform" | "corporate" | "chapters" | "pop";
export type FontName = "Anton" | "Poppins ExtraBold" | "Poppins Bold" | "Poppins SemiBold" | "Serif";

export type VideoTemplate = {
  id: TemplateId;
  /** Shown to the client. */
  name: string;
  /** One plain line for the client: what it feels like. */
  feel: string;
  colours: {
    /** Behind everything (shows at the edges of splits). */
    bg: string;
    /** Seams, icons, the spoken word. */
    accent: string;
    /** Second colour (boxes, the follow button). */
    accent2: string;
    text: string;
    /** Text on the accent colour, set only when the brand's own colour replaces the accent (withColour). */
    onAccent?: string;
  };
  heading: FontName;
  caption: CaptionLook;
  icons: IconLook;
  keyword: KeywordLook;
  transition: TransitionLook;
  frame: FrameLook;
  /** Seam width in px (0 = no line). */
  seam: number;
  /** The split shapes, in the order the video uses them (they take turns). */
  splits: readonly [SplitShape, SplitShape, SplitShape];
};

export const VIDEO_TEMPLATES: Record<TemplateId, VideoTemplate> = {
  neon_documentary: {
    id: "neon_documentary", name: "Neon Documentary", feel: "Kahani wala andaaz: film jaisa rang, chamakte icons, bara peela lafz",
    colours: { bg: "#0b0d12", accent: "#FFD400", accent2: "#FF2D55", text: "#FFFFFF" },
    heading: "Anton", caption: "serif_chip", icons: "neon", keyword: "red_box", transition: "flash", frame: "film", seam: 6,
    splits: ["diagonal", "corner_circle", "slant"],
  },
  bold_pop: {
    id: "bold_pop", name: "Bold Pop", feel: "Tez aur mazedaar: peela aur kaala, stickers aur jhatke",
    colours: { bg: "#111111", accent: "#FFE600", accent2: "#FF4D2E", text: "#FFFFFF" },
    heading: "Anton", caption: "sticker", icons: "sticker", keyword: "sticker", transition: "swipe", frame: "pop", seam: 14,
    splits: ["slant", "three_parts", "v_shape"],
  },
  clean_minimal: {
    id: "clean_minimal", name: "Clean Minimal", feel: "Saaf aur sukoon wala: safaid jagah, patli lakeerein",
    colours: { bg: "#F4F2EE", accent: "#1F6FEB", accent2: "#111111", text: "#FFFFFF" },
    heading: "Poppins SemiBold", caption: "clean", icons: "line", keyword: "underline", transition: "fade", frame: "none", seam: 0,
    splits: ["slant", "corner_window", "corner_circle"],
  },
  corporate_pro: {
    id: "corporate_pro", name: "Corporate Pro", feel: "Professional: gehra neela, saaf dabbe, bharosa",
    colours: { bg: "#0A1A33", accent: "#3DA9FF", accent2: "#0F3D7A", text: "#FFFFFF" },
    heading: "Poppins ExtraBold", caption: "box", icons: "line", keyword: "box", transition: "slide", frame: "corporate", seam: 8,
    splits: ["slant", "corner_window", "three_parts"],
  },
  luxury_gold: {
    id: "luxury_gold", name: "Luxury Gold", feel: "Shahi: kaala aur sunehra, film ki patti, aahista badalte scene",
    colours: { bg: "#000000", accent: "#D4AF37", accent2: "#8C6A1F", text: "#FFFFFF" },
    heading: "Serif", caption: "gold_serif", icons: "gold", keyword: "gold", transition: "fade", frame: "letterbox", seam: 3,
    splits: ["diagonal", "corner_window", "slanted_band"],
  },
  breaking_news: {
    id: "breaking_news", name: "Breaking News", feel: "Khabron wala: laal patti, LIVE, chalti hui line",
    colours: { bg: "#0d0d0d", accent: "#E10600", accent2: "#FFFFFF", text: "#FFFFFF" },
    heading: "Poppins ExtraBold", caption: "news", icons: "line", keyword: "news", transition: "flash", frame: "ticker", seam: 8,
    splits: ["slanted_band", "corner_window", "three_parts"],
  },
  notebook: {
    id: "notebook", name: "Notebook", feel: "Diary jaisa: kaghaz, marker ki lakeer, haath se bane icons",
    colours: { bg: "#F3EBD8", accent: "#FFD23F", accent2: "#E4572E", text: "#1D1D1D" },
    heading: "Poppins ExtraBold", caption: "marker", icons: "doodle", keyword: "marker", transition: "slide", frame: "paper", seam: 0,
    splits: ["corner_window", "v_shape", "diagonal"],
  },
  split_story: {
    id: "split_story", name: "Split Story", feel: "Har scene naya tukda: teen hisse, V shape, tirchi patti",
    colours: { bg: "#101418", accent: "#00E09E", accent2: "#FF7A00", text: "#FFFFFF" },
    heading: "Poppins ExtraBold", caption: "bubble", icons: "line", keyword: "tag", transition: "slide", frame: "chapters", seam: 10,
    splits: ["three_parts", "v_shape", "slanted_band"],
  },
  podcast_clip: {
    id: "podcast_clip", name: "Podcast Clip", feel: "Podcast ka hissa: awaaz ki lehrein, bare lafz beech mein",
    colours: { bg: "#0f0f14", accent: "#FF5A36", accent2: "#FFC23D", text: "#FFFFFF" },
    heading: "Anton", caption: "big_center", icons: "neon", keyword: "tag", transition: "cut", frame: "waveform", seam: 5,
    splits: ["corner_circle", "slant", "diagonal"],
  },
  // Studio Pop (owner, 16 Dec 2026): NOT drawn by TemplateReel. The speaker stands cut out on a light
  // studio backdrop and animated blocks (spinning reel cards, a phone feed, wall cards, glossy words
  // behind the head...) are placed per sentence by the studio director (lib/studio-director.ts) and
  // lib/studio-layout.ts; remotion/studio/StudioReel.tsx draws it. The split shapes are never used.
  studio_pop: {
    id: "studio_pop", name: "Studio Pop", feel: "Studio jaisa: kata hua speaker, ghoomte cards, phone feed, bare chamakte lafz",
    colours: { bg: "#E6E6EA", accent: "#DA1B3F", accent2: "#111114", text: "#111114" },
    heading: "Poppins ExtraBold", caption: "clean", icons: "line", keyword: "tag", transition: "cut", frame: "none", seam: 0,
    splits: ["slant", "corner_window", "diagonal"],
  },
  // Black Studio (owner, 22 Dec 2026: "black aur light lime, bilkul is reel jaisa"): the same way of
  // working as Studio Pop (speaker cut out, own composition) with its own places and moves, on black
  // (lib/black-layout.ts, remotion/studio/BlackBlocks.tsx).
  black_studio: {
    id: "black_studio", name: "Black Studio", feel: "Kala studio, light lime: seedhiyon jaise cards, bare chamakte lafz sir ke peeche",
    colours: { bg: "#0A0A0D", accent: "#CFFF70", accent2: "#FFFFFF", text: "#FFFFFF" },
    heading: "Poppins ExtraBold", caption: "clean", icons: "line", keyword: "tag", transition: "cut", frame: "none", seam: 0,
    splits: ["slant", "corner_window", "diagonal"],
  },
};

/** Templates drawn by their own composition instead of TemplateReel (no split scenes). */
export const STUDIO_TEMPLATES: readonly TemplateId[] = ["studio_pop", "black_studio"];
export const isStudioTemplate = (id: TemplateId): boolean => STUDIO_TEMPLATES.includes(id);

export const ICON_NAMES = ["home", "users", "bed", "money", "pin", "calendar", "briefcase", "rocket"] as const;
export type IconName = (typeof ICON_NAMES)[number];

/** One part of the script, timed, with what it may show. */
export type TemplatePart = {
  role: "hook" | "point" | "cta";
  start_s: number;
  end_s: number;
  /** Stock clips found for this part: a wide one, a tall one, a second one (any may be missing). */
  broll?: { wide?: string; tall?: string; extra?: string };
  icon?: IconName;
  /** A word or two to box when it is said. */
  keyword?: { text: string; at_s: number };
  /** A big word or year in the middle of the screen when it is said. */
  giant?: { text: string; at_s: number };
};

export type TemplateScene = {
  kind: "face" | "split";
  start_s: number;
  end_s: number;
  shape?: SplitShape;
  /** The clip for each picture region (labels of the media map). */
  broll?: string;
  broll2?: string;
  icon?: IconName;
  keyword?: { text: string; at_s: number };
  giant?: { text: string; at_s: number };
  /** Counted from 1 over the split scenes (Split Story shows "01", "02"...). */
  chapter?: number;
};

/**
 * Scenes for a template: the hook and the ask stay on the face; every other part with a clip
 * becomes a split, the shapes taking turns in the template's order (never the same shape twice
 * running). A part with no clip stays on the face. Pure.
 */
export function planTemplateScenes(template: VideoTemplate, parts: TemplatePart[], options: { noCircle?: boolean } = {}): TemplateScene[] {
  let turn = 0;
  let last: SplitShape | null = null;
  // "No circle in this video" (re-edit box): the template's other shapes take turns.
  const shapes = options.noCircle ? template.splits.filter((x) => x !== "corner_circle") : template.splits;
  return parts.map((part) => {
    const base = { start_s: part.start_s, end_s: part.end_s, icon: part.icon, keyword: part.keyword, giant: part.giant };
    const clips = part.broll ?? {};
    if (part.role !== "point" || !(clips.wide || clips.tall || clips.extra)) return { kind: "face", ...base };
    let shape = shapes[turn % shapes.length]!;
    if (shape === last) shape = shapes[++turn % shapes.length]!;
    turn++;
    last = shape;
    const geometry = SPLIT_GEOMETRY[shape];
    const first = geometry.wants === "tall" ? clips.tall ?? clips.wide ?? clips.extra : clips.wide ?? clips.tall ?? clips.extra;
    const second = [clips.extra, clips.wide, clips.tall].find((c) => c && c !== first) ?? first;
    return { kind: "split", ...base, shape, broll: first, broll2: second, chapter: turn };
  });
}

/** The transform that puts the face picture's head at (x, y) at the given size. */
/** A silence this long in the voice is a pause. */
export const STILL_PAUSE_S = 0.25;
/** A voice that is silent for this long at its very start: the first frame is the speaker at rest. */
const STILL_LEAD_S = 0.1;

/**
 * The moment of the speaker's still picture on the end card (owner, 11 Dec 2026: "he must not be
 * talking"), from the real silences in the voice (ffmpeg silencedetect on the raw render; speech-to-
 * text word times are too rough). Measured on Sir's demo (11 Dec): the mouth is closed on the first
 * frame before the first word, but already opening in the middle of that silence and still a little
 * open in the middle of a pause between sentences. So: the first frame when the voice starts silent;
 * else the early part of the longest pause (the mouth has just closed, not yet opening for the next
 * word); else the first frame. Pure.
 */
export function stillMomentS(silences: readonly { start_s: number; end_s: number }[], durationS: number): number {
  const last = Math.max(0, durationS - 1 / TEMPLATE_FPS);
  const ranges = silences.map((r) => ({ from: Math.max(0, r.start_s), to: Math.min(durationS, r.end_s) }));
  if (ranges.some((r) => r.from <= 0.05 && r.to - r.from >= STILL_LEAD_S)) return 0;
  const best = ranges.filter((r) => r.to - r.from >= STILL_PAUSE_S).sort((x, y) => y.to - y.from - (x.to - x.from))[0];
  if (!best) return 0;
  return Math.round(Math.min(last, best.from + 0.4 * (best.to - best.from)) * 1000) / 1000;
}

export function headTransform(
  head: { x: number; y: number; scale: number },
  face?: FacePlacement | null,
  /** The box the picture must fill (the region's outline); default: the screen for a screen-size region. */
  cover?: Box | null,
): { left: number; top: number; scale: number } {
  const fit = face?.fit ?? null;
  const adjust = face?.adjust ?? null;
  if (!fit && !adjust) return { left: head.x - HEAD.x * head.scale, top: head.y - HEAD.y * head.scale, scale: head.scale };
  // The measured face takes the place of the designed one (Sir's): its centre lands where his
  // centre lands in the design, at his size; then the team's nudge (screen pixels, zoom).
  const f = fit ?? FACE_REF;
  const fitZoom = fit ? Math.min(FIT_ZOOM.max, Math.max(FIT_ZOOM.min, FACE_REF.size / Math.max(1, fit.size))) : 1;
  // The picture always fills its region: never smaller than the region, never moved so far that
  // an edge of the picture shows inside it (a close-up face is made smaller only that far).
  const box = cover ?? (head.scale >= 1 ? { x0: 0, y0: 0, x1: TEMPLATE_W, y1: TEMPLATE_H } : null);
  const wanted = head.scale * fitZoom * (adjust?.zoom ?? 1);
  const scale = box ? Math.max(wanted, (box.x1 - box.x0) / TEMPLATE_W, (box.y1 - box.y0) / TEMPLATE_H) : wanted;
  const landX = head.x + (FACE_REF.x - HEAD.x) * head.scale;
  const landY = head.y + (FACE_REF.y - HEAD.y) * head.scale;
  let left = landX - f.x * scale + (adjust?.x ?? 0);
  let top = landY - f.y * scale + (adjust?.y ?? 0);
  if (box) {
    left = Math.min(box.x0, Math.max(box.x1 - TEMPLATE_W * scale, left));
    top = Math.min(box.y0, Math.max(box.y1 - TEMPLATE_H * scale, top));
  }
  return { left, top, scale };
}

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** The bounding box of a region's outline (CSS polygon / inset / circle / none). Pure. */
export function clipBox(clip: string): Box {
  if (clip === "none") return { x0: 0, y0: 0, x1: TEMPLATE_W, y1: TEMPLATE_H };
  const nums = [...clip.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
  if (clip.startsWith("polygon")) {
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    return {
      x0: Math.max(0, Math.min(...xs)),
      y0: Math.max(0, Math.min(...ys)),
      x1: Math.min(TEMPLATE_W, Math.max(...xs)),
      y1: Math.min(TEMPLATE_H, Math.max(...ys)),
    };
  }
  if (clip.startsWith("inset")) {
    const [top = 0, right = 0, bottom = 0, left = 0] = nums;
    return {
      x0: left,
      y0: top,
      x1: TEMPLATE_W - right,
      y1: TEMPLATE_H - bottom,
    };
  }
  const [r = 0, cx = 0, cy = 0] = nums;
  return { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
}

/** One plain English line per template for the picker (client + admin). */
export const TEMPLATE_ABOUT: Record<TemplateId, string> = {
  neon_documentary: "Story style: film colours, glowing icons, one big yellow word.",
  bold_pop: "Fast and fun: yellow and black, stickers, quick cuts.",
  clean_minimal: "Calm and clean: lots of space, thin lines.",
  corporate_pro: "Professional: deep blue, neat boxes, trust.",
  luxury_gold: "Premium: black and gold, cinema bars, slow changes.",
  breaking_news: "News style: red bar, LIVE tag, moving headline.",
  notebook: "Diary style: paper, marker lines, hand-drawn icons.",
  split_story: "A new shape every scene: three parts, V shape, slanted band.",
  podcast_clip: "Podcast style: sound waves, big words in the middle.",
  studio_pop: "Studio style: the speaker cut out on a light studio, spinning cards, a phone feed, big glossy words.",
  black_studio: "Dark studio: the speaker cut out on black with light lime words, cards like stairs above the head and down the side.",
};
