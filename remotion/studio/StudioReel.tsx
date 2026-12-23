import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Img,
  interpolate,
  Loop as RemotionLoop,
  OffthreadVideo,
  random,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { StillFace } from "../templates/EndCard";
import { BlackCaptions, BlackCuts, BlackLight, BlackLine, BlackWord, Blocks, Burst, ChestWords, DotWave, Floor, Framed, Sparkles, Swing, Tag, type BlackCut } from "./BlackBlocks";
import { FullScreen, Mobile, Polaroids } from "./PictureShows";
import { headTransform, VIDEO_TEMPLATES, type FacePlacement } from "../../lib/templates";
import { backgroundLook, isDark, mix, type BackgroundLook, type StudioBackground } from "../../lib/studio-background";
import { CARD_TYPE_STEP_S, CLOCK_CARD_SCALE, clockCircle, onClock, STUDIO_END } from "../../lib/studio-blocks";
import type { CameraLook, CardLook, CutLook, FontLook, HelixLook, TextureLook, WordLook } from "../../lib/studio-looks";

// Studio Pop (owner, 16 Dec 2026: "bilkul in videos jaisa", from the 15 Dec sample in
// remotion/reference-sample/): one 1080x1920 reel like the two reference edits. Light studio, the
// speaker cut out (a transparent video; without one the speaker's own video fills the frame), huge
// glossy words BEHIND the head, thin hand-drawn loops, stickers, glass cards, round buttons, + × ○ □
// marks, pixel bursts, spinning reel cards, a phone feed, wall cards, a search bar typing the line, a
// follow bar clicked by a pointer, blur-zoom and white-wash cuts, the speaker bigger or smaller per
// shot (allowed in the new styles only, owner 15 Dec 2026). Every element is a timed block placed by
// lib/studio-layout.ts from the studio director's choices; every red and pink comes from the
// brand colour (C below). Silent: FFmpeg adds the voice, music and sounds.

export const STUDIO_SIZE = { width: 1080, height: 1920, fps: 30 } as const;

const INK = "#111114";
const GREY = "#8C8C93";

// ---------------------------------------------------------------------------
// The brand colour. Set once per render by StudioReel (all frames of one render use the same props).
// ---------------------------------------------------------------------------

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** a → b by t (0..1), as #rrggbb. */
export function mixHex(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
type Palette = { red: string; deep: string; pink: string; rgb: string; softRgb: string; deepRgb: string };
export function paletteFor(accent: string): Palette {
  const deep = mixHex(accent, "#000000", 0.28);
  const soft = mixHex(accent, "#ffffff", 0.55);
  return { red: accent, deep, pink: mixHex(accent, "#ffffff", 0.5), rgb: hexRgb(accent).join(","), softRgb: hexRgb(soft).join(","), deepRgb: hexRgb(deep).join(",") };
}
/** The reference reels' deep crimson (17 Dec 2026: the brighter #F0213F with a pale top looked washed out). */
export const STUDIO_ACCENT = "#DA1B3F";
let C: Palette = paletteFor(STUDIO_ACCENT);
/** The accent mixed with white (t = 1: white). */
const tint = (t: number) => mixHex(C.red, "#ffffff", t);
/** The accent mixed with black (t = 1: black). */
const shade = (t: number) => mixHex(C.red, "#000000", t);

/** Media label → file in the render's public folder (and its length, so short clips loop). */
let MEDIA: Record<string, { src: string; duration_s: number; still?: boolean }> = {};
/**
 * No cut-out: the text floats over the speaker's own room (often dark), so loose text is white
 * with a soft dark shadow instead of near-black. Set by StudioReel like C.
 */
let ON_PHOTO = false;
/** Icons on the brand colour: white, or near-black on Black Studio's light lime. */
let ON_ACCENT = "#fff";
/** Colour + shadow of text that floats with no card behind it. */
const loose = (): CSSProperties => (ON_PHOTO ? { color: "#fff", textShadow: "0 3px 14px rgba(0,0,0,0.6), 0 1px 3px rgba(0,0,0,0.5)" } : { color: INK });

type At = { at: number; until?: number; /** Drawn behind the speaker (the head covers it). */ behind?: boolean };
/** The small icons a said word brings (lib/studio-layout.ts WORD_ICONS). */
export type WordIconName = "clock" | "moon" | "sun" | "coin" | "house" | "phone" | "heart" | "pulse" | "food" | "drop" | "bulb" | "chart" | "star" | "fire" | "chat" | "shield" | "book" | "target" | "plane" | "gift" | "check" | "user";
export type IconName = "house" | "bed" | "wallet" | "hotel" | "pin" | "pencil" | "user" | "play" | "heart" | "plus" | "check" | "calendar";
export type CardKind = "menu" | "chart" | "doc" | IconName;

export type StudioEl =
  | ({ kind: "label"; style: "pill" | "cursor" | "plain" | "thin" | /** Black Studio: over / under the big word. */ "arc" | "under"; text: string; x: number; y: number; size?: number; align?: "left" | "center"; /** When each word is said (s). */ times?: number[] } & At)
  | ({ kind: "big"; text: string; x?: number; y: number; size: number; tone: "gloss" | "ink" | "deep"; italic?: boolean; behind?: boolean; /** How it lands (lib/studio-looks.ts); absent = rise. */ entry?: WordLook; /** Black Studio (lib/black-layout.ts): its own letters, a glow, a tilt, when they leave. */ skin?: "black"; glow?: boolean; tilt?: number; out?: number } & At)
  | ({ kind: "sticker"; text: string; x: number; y: number; rotate: number; style: "white" | "grey"; size?: number } & At)
  | ({ kind: "loop"; x: number; y: number; w: number; h: number; tilt?: number; ghost?: boolean } & At)
  | ({ kind: "swoosh"; x: number; y: number; w: number } & At)
  | ({ kind: "scribble"; d: string; out: number } & At)
  | ({ kind: "card"; card: CardKind; x: number; y: number; w?: number; tilt?: number; tick?: number; /** Typed under the card after the click (tick), one letter every CARD_TYPE_STEP_S. */ text?: string } & At)
  | ({ kind: "button"; icon: IconName; x: number; y: number; red?: boolean } & At)
  /** A small animated icon for a thing said (lib/studio-layout.ts wordIcons), until the part ends. */
  | ({ kind: "icon"; icon: WordIconName; x: number; y: number; until: number } & At)
  | ({ kind: "marks"; items: { x: number; y: number; ch: "+" | "×" | "○" | "□"; red?: boolean }[] } & At)
  | ({ kind: "people"; x: number; y: number; pill: string } & At)
  | ({ kind: "kinetic"; words: { text: string; at: number }[]; y: number; size?: number } & At)
  | ({ kind: "pixels"; x: number; y: number; spread: number; count: number; seed: string } & At)
  | ({ kind: "ring"; x: number; y: number; r: number } & At)
  | ({ kind: "alert"; text: string; typeEnd: number; x: number; y: number; w: number } & At)
  | ({ kind: "follow"; text: string; clickAt: number; y: number } & At)
  | ({ kind: "pin"; textAt: number; x: number; y: number; text: string; sub: string } & At)
  | ({ kind: "calendar"; x: number; y: number } & At)
  /** Name cards (18 Dec 2026): one tilted 3D card per person named, each when the name is said. */
  | ({ kind: "names"; items: { name: string; at: number; x: number; y: number; side: -1 | 1 }[] } & At)
  | ({ kind: "glow"; x: number; y: number; r: number } & At)
  | ({ kind: "photos"; items: { src: string; x: number; y: number; w: number; h: number; tilt: number; at: number; from: "left" | "right" | "top" }[] } & At)
  | ({ kind: "collage"; x: number; y: number; a: { src: string; tag: string; feed?: string[] }; b: { src: string; tag: string; feed?: string[] }; nextAt: number; /** When the phones fly off (zoom blur). */ out?: number } & At)
  | ({ kind: "stack"; top: string; main: string; under: string; x: number; y: number; size: number } & At)
  | ({ kind: "retro"; text: string; x: number; y: number; size: number; mouseAt?: number; /** The mouse writes it: letters appear left to right until this time. */ writeUntil?: number } & At)
  | ({ kind: "pointer"; path: [number, number][]; clicks: number[]; dur: number } & At)
  /**
   * The brown-chair reel's mouse: it flies in on a curve, presses at the start of the big word's place
   * and runs across it; the word is written under it letter by letter (its own "retro" element with
   * writeUntil = releaseAt), then sparks when it lets go.
   */
  | ({ kind: "drag"; path: [number, number][]; pressAt: number; releaseAt: number; x1: number } & At)
  | ({ kind: "helix"; x: number; top: number; bottom: number; amp: number; out: number; /** Which line (lib/studio-looks.ts); absent = dna. */ style?: HelixLook } & At)
  | ({ kind: "pixelRing"; x: number; y: number; r: number; band: number } & At)
  | ({ kind: "pixelCorners"; dur: number } & At)
  | ({ kind: "disc"; x: number; y: number; r: number } & At)
  | ({ kind: "wall"; items: { x: number; y: number; w: number; h: number; at: number; src?: string; swap?: string; swapAt?: number; caption?: string; text?: string[] }[] } & At)
  /** Black Studio's pieces (lib/black-layout.ts, drawn in BlackBlocks.tsx). */
  | ({ kind: "framed"; mono?: boolean; out?: number; items: { src: string; x: number; y: number; w: number; h: number; tilt: number; at: number }[] } & At)
  /** Both studio templates (lib/picture-shows.ts, drawn in PictureShows.tsx): a phone, a full screen clip, white-edged photos. */
  | ({ kind: "mobile"; src: string; x: number; y: number; w: number; h: number; side: -1 | 1 } & At)
  | ({ kind: "full"; src: string; out: number } & At)
  | ({ kind: "polaroid"; items: { src: string; x: number; y: number; w: number; h: number; tilt: number; at: number; text: string }[] } & At)
  | ({ kind: "tag"; text: string; x: number; y: number; side: -1 | 1 } & At)
  | ({ kind: "dotWave"; x: number; y: number } & At)
  /** Black Studio: a faint grid on the floor behind the speaker. */
  | ({ kind: "floor"; y: number; out: number } & At)
  | ({ kind: "blocks"; x: number; y: number; seed: string } & At)
  | ({ kind: "burst"; x: number; y: number; r: number } & At)
  | ({ kind: "swing"; side: -1 | 1; y0: number; y1: number } & At)
  | ({ kind: "chest"; top: string; main: string; mainAt: number; x: number; y: number; size: number } & At)
  | ({
      kind: "reels";
      w: number;
      h: number;
      /** fly = seconds for the clock circle's one round (it lands, then floats). */
      items: { src: string; x: number; y: number; tilt: number; at: number; dir?: 1 | -1; caption?: string; fly?: number; turn?: number }[];
      /** With the cut-out: the ring round the head the orbit and wheel cards travel on (behind it, then in front). */
      orbit?: { cx: number; cy: number; rx: number; ry: number; hw?: number };
      /** How the cards come (lib/studio-looks.ts); absent = orbit with a ring, else spin on the spot. */
      motion?: CardLook | "spin";
    } & At);

export type StudioBeat = { start: number; end: number; els: StudioEl[] };

export type StudioReelProps = {
  duration_s: number;
  /**
   * QA box live preview (owner, 18 Dec 2026): one still picture of a single layer. plate = the scene
   * without its big word, picture cards and captions (the caller leaves those out of `beats`);
   * word = only the words in `beats` on a see-through background; person = only the cut-out
   * speaker on a see-through background. Absent = the whole video.
   */
  preview?: "plate" | "word" | "person";
  /** The speaker cut out (transparent video), or null: then `face` fills the frame. */
  person: { src: string } | null;
  /** The cut-out speaker is drawn this much lower, so the body ends at the frame's bottom (px, Black Studio). */
  drop?: number;
  /** The speaker's own video (the end card's still picture, and the picture when there is no cut-out). */
  face: { src: string; duration_s: number } | null;
  /** Media label → file (stock clips and photos), filled by lib/scenes-render.ts. */
  media: Record<string, { src: string; duration_s: number; still?: boolean }>;
  beats: StudioBeat[];
  /** Blur-zoom cuts (the picture smears and jumps). */
  whips: number[];
  /** White-wash cuts (the picture fades to a soft white blur and back). */
  washes: number[];
  /** The speaker's size per shot (scaled from the bottom centre); changes happen under a cut. */
  shots: { start: number; scale: number; /** Steps this far to the side (px, Black Studio). */ x?: number }[];
  /** Pushes on the whole picture. */
  zooms: { start: number; end: number; from: number; to: number; ease?: "slow" | "snap" }[];
  /** The words as said (captions); hidden in `quiet` (a bar or a big word already says them). */
  words: { text: string; start_s: number; end_s: number }[];
  quiet: [number, number][];
  /** The brand colour (#RRGGBB) in place of the red; absent = the reference red. */
  colour?: string;
  name: string;
  role: string;
  /** The closing card: from start_s, the face video's still at still_s. */
  end_card?: { start_s: number; still_s: number };
  face_place?: FacePlacement;
  /**
   * What stands behind the cut-out speaker (lib/studio-background.ts); absent = the soft grey
   * studio. A photo comes in `media.background`. Without a cut-out the speaker's own video fills
   * the frame, as before.
   */
  background?: StudioBackground | null;
  /**
   * Stretches with no speaker (lib/speaker-track.ts): the uploaded picture plays as it is, full
   * frame, over everything (an already-edited upload's number screens, maps, split screens...).
   */
  as_is?: [number, number][];
  /** Cuts drawn over the picture (the whips, washes and pixel corners are their own lists). */
  cuts?: { at: number; kind: Exclude<CutLook, "whip" | "flash" | "pixel"> | BlackCut }[];
  /** This video's camera, texture and letters (lib/studio-looks.ts); absent = push, clean, archivo. */
  camera?: CameraLook;
  texture?: TextureLook;
  fonts?: FontLook;
  /** How long moves take (1 = as designed; a slow speaker gets slower moves). */
  tempo?: number;
  /** black = the Black Studio template (lib/black-layout.ts): black room, light lime, its own pieces. */
  variant?: "black";
  /** Moments the whole picture goes soft for a blink (Black Studio's cuts). */
  blurs?: number[];
};

// ---------------------------------------------------------------------------
// Fonts and timing helpers
// ---------------------------------------------------------------------------

const FONTS = [
  { family: "Wide", file: "ArchivoBlack-Regular.ttf" },
  { family: "Heavy", file: "ArchivoBlack-Regular.ttf" },
  { family: "HeavyItalic", file: "Barlow-BlackItalic.ttf" },
  { family: "Retro", file: "Bungee-Regular.ttf" },
  { family: "Anton", file: "Anton-Regular.ttf" },
  { family: "ThinItalic", file: "Poppins-LightItalic.ttf" },
  { family: "Plain", file: "Poppins-SemiBold.ttf" },
  { family: "PoppinsXB", file: "Poppins-ExtraBold.ttf" },
  { family: "PoppinsB", file: "Poppins-Bold.ttf" },
  { family: "PoppinsSB", file: "Poppins-SemiBold.ttf" },
  // The end card's names (remotion/templates/EndCard.tsx).
  { family: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf" },
  { family: "Poppins SemiBold", file: "Poppins-SemiBold.ttf" },
];

function useFonts(): void {
  const [handle] = useState(() => delayRender("Loading Studio Pop fonts"));
  useEffect(() => {
    Promise.all(FONTS.map(({ family, file }) => new FontFace(family, `url(${staticFile(`fonts/${file}`)})`).load().then((f) => document.fonts.add(f))))
      .catch(() => undefined)
      .finally(() => continueRender(handle));
  }, [handle]);
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
/** Ease in and out (a camera that starts and stops softly). */
const smooth = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };
/** The time (0..1) at which `smooth` reaches y: the inverse of smoothstep. */
const unsmooth = (y: number) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp01(y)) / 3);
/** Ease out that goes a little past the end and comes back (a jolt). */
const backOut = (v: number) => { const x = clamp01(v) - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x; };

function useSpring(at: number, stiffness = 190, damping = 13): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - Math.round(at * fps), fps, config: { stiffness, damping } });
}

function useT(): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
}

const centred = (x: number, y: number, extra: CSSProperties = {}): CSSProperties => ({
  position: "absolute",
  left: x,
  top: y,
  transform: "translate(-50%, -50%)",
  ...extra,
});

/** Pink glass (cards in the pink reel): white to blush, a bright rim, a soft pink glow. */
const glass = (): CSSProperties => ({
  background: `linear-gradient(150deg, #ffffff 0%, ${tint(0.95)} 45%, ${tint(0.86)} 100%)`,
  border: "3px solid rgba(255,255,255,0.95)",
  boxShadow: `0 22px 44px rgba(${C.rgb},0.16), 0 0 0 1.5px rgba(${C.rgb},0.10), inset 0 2px 0 #fff, inset 0 -8px 16px rgba(${C.softRgb},0.22)`,
});

/** The comment bar: brighter, with a wide pink glow. */
const bar = (): CSSProperties => ({
  background: `linear-gradient(180deg, #ffffff 0%, ${tint(0.95)} 60%, ${tint(0.88)} 100%)`,
  border: "3px solid #fff",
  boxShadow: `0 0 0 2px rgba(${C.rgb},0.10), 0 16px 34px rgba(${C.rgb},0.22), 0 0 50px rgba(${C.softRgb},0.25)`,
});

// ---------------------------------------------------------------------------
// Icons (own inline drawings)
// ---------------------------------------------------------------------------

const ICON_PATHS: Record<IconName, ReactNode> = {
  house: (<><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v10h13V10" /><path d="M10 20v-5.5h4V20" /></>),
  bed: (<><path d="M3 6v13" /><path d="M3 14h18v5" /><path d="M21 14v-2.5a2.5 2.5 0 0 0-2.5-2.5H11v5" /><circle cx="7" cy="11" r="1.8" /></>),
  wallet: (<><rect x="3" y="7" width="18" height="13" rx="2.5" /><path d="M16 13.5h2.5" /><path d="M5 7l9.5-3.5L16.5 7" /></>),
  hotel: (<><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2" /><path d="M10 21v-4.5h4V21" /></>),
  pin: (<><path d="M12 21.5s-7-6.6-7-12a7 7 0 0 1 14 0c0 5.4-7 12-7 12z" /><circle cx="12" cy="9.5" r="2.6" /></>),
  pencil: <path d="M4 20l4.2-1L19.5 7.7l-3.2-3.2L5 15.8z" />,
  user: (<><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5" /></>),
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  heart: <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  calendar: (<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
};

function IconSvg({ name, size, color = "#fff", stroke = 2.1, fill = "none" }: { name: IconName; size: number; color?: string; stroke?: number; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
      {ICON_PATHS[name]}
    </svg>
  );
}

const Pointer = ({ size = 70 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M4 2.5l15 9-6.6 1.6 3.8 7-2.6 1.4-3.8-7L5 18.5z" fill={INK} stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" />
  </svg>
);

// ---------------------------------------------------------------------------
// Text blocks
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Motion blur (17 Dec 2026, the brown-chair reel): fast things smear along the way they move,
// not all round. SVG filters with a blur on one axis only, in a few strengths.
// ---------------------------------------------------------------------------

const MB_LEVELS = [2, 4, 7, 11, 16, 24, 34, 48] as const;

function MotionBlurDefs() {
  return (
    <svg width={0} height={0} style={{ position: "absolute" }}>
      <defs>
        {MB_LEVELS.flatMap((n) => [
          <filter key={`x${n}`} id={`mbx-${n}`} x="-60%" y="-10%" width="220%" height="120%"><feGaussianBlur stdDeviation={`${n} 0`} /></filter>,
          <filter key={`y${n}`} id={`mby-${n}`} x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation={`0 ${n}`} /></filter>,
        ])}
      </defs>
    </svg>
  );
}

/** A smear along the larger of the two movements (px of blur), or nothing when it is small. */
function mb(dx: number, dy: number): string | undefined {
  const axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
  const amount = Math.max(Math.abs(dx), Math.abs(dy));
  if (amount < 1.5) return undefined;
  const level = MB_LEVELS.reduce((best, n) => (Math.abs(n - amount) < Math.abs(best - amount) ? n : best), MB_LEVELS[0]);
  return `url(#mb${axis}-${level})`;
}

function Label({ el }: { el: Extract<StudioEl, { kind: "label" }> }) {
  const t = useT();
  const size = el.size ?? 46;
  const s = useSpring(el.at, 230, 16);
  const align = el.align ?? "left";
  const pos: CSSProperties = align === "left" ? { position: "absolute", left: el.x, top: el.y, transform: "translateY(-50%)" } : centred(el.x, el.y);
  if (el.style === "pill") {
    return (
      <div style={{ ...pos, transform: `${pos.transform} scale(${s})`, transformOrigin: "left center", background: INK, color: "#fff", fontFamily: "PoppinsSB", fontSize: size, borderRadius: 999, padding: `${size * 0.16}px ${size * 0.55}px`, whiteSpace: "nowrap" }}>
        {el.text}
      </div>
    );
  }
  // The words come one by one at the moment each is said (the brown-chair reel): a little too big
  // or too small and off the line (a stair), faint first, then dark, and they settle into one line.
  const words = el.text.split(/\s+/).filter(Boolean);
  const thin = el.style === "thin";
  const ink = thin ? C.red : ON_PHOTO ? "#ffffff" : INK;
  const faint = thin ? tint(0.6) : ON_PHOTO ? "#d8d8dc" : "#a7a8ae";
  return (
    <div style={{ ...pos, display: "flex", alignItems: "center", gap: size * 0.35, fontFamily: thin ? "ThinItalic" : "PoppinsSB", fontSize: size, ...(thin ? (ON_PHOTO ? { textShadow: "0 2px 12px rgba(0,0,0,0.75)" } : {}) : { ...loose(), ...(ON_PHOTO ? {} : { textShadow: "0 0 9px rgba(255,255,255,0.95), 0 0 3px rgba(255,255,255,0.9)" }) }), whiteSpace: "nowrap" }}>
      {el.style === "cursor" ? <div style={{ width: size * 0.12, height: size * 1.05, background: C.red, borderRadius: 3, opacity: Math.min(1, s * 2) }} /> : null}
      <span style={{ display: "flex", gap: size * 0.26, alignItems: "baseline" }}>
        {words.map((word, i) => {
          const appear = Math.max(el.at, el.times?.[i] ?? el.at + 0.05 + i * 0.12);
          const k = (t - appear) / 0.5;
          const p = easeOut(k);
          const from = i % 2 ? 1.4 : 0.72;
          const lift = (((i * 37) % 5) - 2) * size * 0.3;
          const dark = clamp01((t - appear) / 0.3);
          return (
            <span key={i} style={{ display: "inline-block", color: mixHex(faint, ink, dark), opacity: t < appear ? 0 : Math.min(1, (t - appear) / 0.08), transform: `translateY(${(1 - p) * lift}px) scale(${from + (1 - from) * p})`, transformOrigin: "50% 70%", filter: k < 0.6 ? mb(0, (1 - p) * Math.abs(lift) * 0.35 + (1 - p) * 4) : undefined }}>
              {word}
            </span>
          );
        })}
      </span>
    </div>
  );
}

/** The big word's looks, made when drawn (the palette is the video's colour, set per render). */
const tones = (): Record<"gloss" | "ink" | "deep", { fill: CSSProperties; filter: string }> => ({
  gloss: {
    // Solid crimson with only a thin light top (the old 70% pale top read pink, not red).
    fill: { backgroundImage: `linear-gradient(180deg, ${tint(0.22)} 0%, ${C.red} 30%, ${C.red} 70%, ${shade(0.2)} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" },
    filter: `drop-shadow(0 4px 0 rgba(${C.deepRgb},0.22)) drop-shadow(0 16px 22px rgba(${C.rgb},0.22))`,
  },
  ink: ON_PHOTO
    ? { fill: { color: "#fff" }, filter: "drop-shadow(0 4px 0 rgba(0,0,0,0.35)) drop-shadow(0 14px 22px rgba(0,0,0,0.45))" }
    : { fill: { color: INK }, filter: "drop-shadow(0 14px 22px rgba(0,0,0,0.18))" },
  deep: {
    fill: { backgroundImage: `linear-gradient(180deg, ${tint(0.12)} 0%, ${shade(0.15)} 55%, ${C.deep} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" },
    filter: `drop-shadow(1.5px 1.5px 0 ${shade(0.43)}) drop-shadow(1.5px 1.5px 0 ${shade(0.5)}) drop-shadow(1.5px 1.5px 0 ${shade(0.56)}) drop-shadow(1.5px 1.5px 0 ${shade(0.62)}) drop-shadow(0 18px 22px rgba(${C.deepRgb},0.35))`,
  },
});

/** Huge word: each letter arrives blurred and too big, then settles (like the references). */
function Big({ el }: { el: Extract<StudioEl, { kind: "big" }> }) {
  const t = useT();
  const tone = tones()[el.tone];
  const letters = [...el.text];
  const shownAll = easeOut((t - el.at - letters.length * 0.035) / 0.3);
  const family = el.tone === "deep" ? (el.italic ? "HeavyItalic" : "Heavy") : BIG_FONT;
  if (el.entry === "extrude") {
    return (
      <ExtrudedWord
        el={el}
        fill={tone.fill}
        style={{ position: "absolute", left: (el.x ?? 540) - 600, width: 1200, top: el.y - el.size * 0.6, textAlign: "center", fontFamily: family, fontSize: el.size, lineHeight: `${el.size * 1.2}px`, letterSpacing: -el.size * 0.03, whiteSpace: "nowrap", filter: tone.filter }}
      />
    );
  }
  return (
    <>
    {el.tone === "gloss" ? (
      <div style={{ position: "absolute", left: (el.x ?? 540) - 600, width: 1200, top: el.y - el.size * 0.6, textAlign: "center", fontFamily: family, fontSize: el.size, lineHeight: `${el.size * 1.2}px`, letterSpacing: -el.size * 0.04, whiteSpace: "nowrap", color: C.red, filter: "blur(26px)", opacity: 0.18 * shownAll }}>
        {el.text}
      </div>
    ) : null}
    <div
      style={{
        position: "absolute",
        left: (el.x ?? 540) - 600,
        width: 1200,
        top: el.y - el.size * 0.6,
        textAlign: "center",
        fontFamily: family,
        fontStyle: el.italic ? "italic" : "normal",
        fontSize: el.size,
        lineHeight: `${el.size * 1.2}px`,
        letterSpacing: el.tone === "deep" ? -el.size * 0.02 : -el.size * 0.04,
        whiteSpace: "nowrap",
        filter: tone.filter,
        transform: undefined,
      }}
    >
      <BigLetters el={el} fill={tone.fill} />
    </div>
    </>
  );
}

function Sticker({ el }: { el: Extract<StudioEl, { kind: "sticker" }> }) {
  const s = useSpring(el.at, 240, 12);
  const size = el.size ?? 56;
  const style: CSSProperties =
    el.style === "white"
      ? { background: "#fff", color: INK, borderRadius: 18, padding: `${size * 0.12}px ${size * 0.4}px`, boxShadow: "0 14px 28px rgba(0,0,0,0.18)", fontFamily: "Wide" }
      : ON_PHOTO
        ? { color: "#fff", fontFamily: "Wide", textShadow: "4px 5px 0 rgba(0,0,0,0.45)" }
        : { color: INK, fontFamily: "Wide", textShadow: "4px 5px 0 #cfcfd6" };
  const t = useT();
  const u = easeOut((t - el.at - 0.2) / 0.35);
  return (
    <div style={centred(el.x, el.y, { ...style, fontSize: size, whiteSpace: "nowrap", transform: `translate(-50%, -50%) rotate(${el.rotate * s}deg) scale(${s})` })}>
      {el.text}
      {el.style === "grey" ? (
        <svg style={{ position: "absolute", left: "8%", bottom: -size * 0.32 }} width="84%" height={size * 0.4} viewBox="0 0 100 20" preserveAspectRatio="none">
          <path d="M2 12 C 12 4, 20 18, 30 10 S 48 4, 58 11 S 78 16, 98 8" fill="none" stroke={C.red} strokeWidth={4} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - u} />
        </svg>
      ) : null}
    </div>
  );
}

/** Words fly in from all over, in different sizes, and settle into one line. */
function Kinetic({ el }: { el: Extract<StudioEl, { kind: "kinetic" }> }) {
  const t = useT();
  const size = el.size ?? 48;
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: el.y - size * 0.6, textAlign: "center", fontFamily: "PoppinsSB", fontSize: size, ...loose(), lineHeight: 1.2 }}>
      {el.words.map((w, i) => {
        const p = easeOut((t - w.at) / 0.38);
        const dx = (random(`kx${el.at}-${i}`) - 0.5) * 520;
        const dy = (random(`ky${el.at}-${i}`) - 0.5) * 300;
        const rot = (random(`kr${el.at}-${i}`) - 0.5) * 40;
        const grow = 0.5 + random(`ks${el.at}-${i}`) * 1.4;
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              margin: `0 ${size * 0.13}px`,
              opacity: Math.min(1, p * 2.5),
              transform: `translate(${(1 - p) * dx}px, ${(1 - p) * dy}px) rotate(${(1 - p) * rot}deg) scale(${grow + (1 - grow) * p})`,
              color: p < 0.9 ? GREY : ON_PHOTO ? "#fff" : INK,
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Drawn marks
// ---------------------------------------------------------------------------

/** A thin hand-drawn loop with a tail, plus a faint grey twin (as in the references). */
function Loop({ el }: { el: Extract<StudioEl, { kind: "loop" }> }) {
  const t = useT();
  const p = easeOut((t - el.at) / 0.45);
  const { w, h } = el;
  const d = `M ${w * 0.62} ${h * 0.04} C ${w * 1.02} ${h * 0.02}, ${w * 1.04} ${h * 0.84}, ${w * 0.5} ${h * 0.95} C ${w * 0.02} ${h * 1.03}, ${-w * 0.03} ${h * 0.22}, ${w * 0.38} ${h * 0.07} C ${w * 0.56} ${h * 0.02}, ${w * 0.82} ${h * 0.06}, ${w * 0.96} ${h * 0.2}`;
  return (
    <svg style={centred(el.x, el.y, { transform: `translate(-50%, -50%) rotate(${el.tilt ?? -4}deg)` })} width={w} height={h} viewBox={`-20 -20 ${w + 40} ${h + 40}`} overflow="visible">
      {el.ghost ? <path d={d} transform={`translate(18 -14) scale(0.97)`} fill="none" stroke="#9b9ba3" strokeWidth={3} strokeLinecap="round" opacity={0.55} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} /> : null}
      <path d={d} fill="none" stroke={C.red} strokeWidth={5.5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
    </svg>
  );
}

function Swoosh({ el }: { el: Extract<StudioEl, { kind: "swoosh" }> }) {
  const t = useT();
  const p = easeOut((t - el.at) / 0.3);
  const w = el.w;
  const d = `M 0 30 C ${w * 0.35} 12, ${w * 0.7} 4, ${w} 0`;
  return (
    <svg style={centred(el.x, el.y)} width={w} height={40} viewBox={`-6 -6 ${w + 12} 50`} overflow="visible">
      <path d={d} fill="none" stroke={C.red} strokeWidth={9} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
    </svg>
  );
}

/** A red freehand line over the speaker that draws itself, then draws away. */
function Scribble({ el }: { el: Extract<StudioEl, { kind: "scribble" }> }) {
  const t = useT();
  const p = easeOut((t - el.at) / 0.5);
  const q = easeOut((t - el.out) / 0.35);
  return (
    <svg style={{ position: "absolute", left: 0, top: 0 }} width={1080} height={1920} viewBox="0 0 1080 1920">
      <path d={el.d} fill="none" stroke={C.red} strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray={`${p - q} 1`} strokeDashoffset={-q} />
    </svg>
  );
}

/** Four-point sparkle, bold ×, outlined circle and rounded square (the references' little marks). */
function MarkShape({ ch, red, light }: { ch: "+" | "×" | "○" | "□"; red?: boolean; light?: boolean }) {
  const c = red ? C.red : (light ?? ON_PHOTO) ? "#fff" : INK;
  if (ch === "+")
    return (
      <svg width={52} height={52} viewBox="0 0 24 24"><path d="M12 1.5c.7 6 3.8 9.3 10.5 10.5C15.8 13.2 12.7 16.3 12 22.5 11.3 16.3 8.2 13.2 1.5 12 8.2 10.8 11.3 7.5 12 1.5z" fill={c} /></svg>
    );
  if (ch === "×")
    return <svg width={40} height={40} viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke={c} strokeWidth={4.2} strokeLinecap="round" /></svg>;
  if (ch === "○") return <div style={{ width: 40, height: 40, borderRadius: 999, border: `4.5px solid ${c}` }} />;
  return <div style={{ width: 34, height: 34, borderRadius: 8, border: `4px solid ${red ? C.red : "#9d9da5"}`, transform: "rotate(18deg)" }} />;
}

function Marks({ el }: { el: Extract<StudioEl, { kind: "marks" }> }) {
  const t = useT();
  return (
    <>
      {el.items.map((it, i) => {
        const p = easeOut((t - el.at - i * 0.05) / 0.3);
        const spin = it.ch === "+" ? Math.sin((t - el.at) * 2 + i) * 12 : (t - el.at) * 14;
        return (
          <div key={i} style={centred(it.x, it.y + Math.sin(t * 2 + i) * 6, { opacity: p, transform: `translate(-50%, -50%) scale(${p}) rotate(${spin}deg)` })}>
            <MarkShape ch={it.ch} red={it.red} />
          </div>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Cards and buttons (pink glass, as in the pink reel)
// ---------------------------------------------------------------------------

/**
 * The small app cards (17 Dec 2026, owner: "like the reference, with animation inside"): a white card
 * with three window dots; inside, bars type in one after another behind a red caret, a chart line
 * draws with its arrow riding the tip, or a pointer comes in and clicks the document.
 */
const paper = (): CSSProperties => ({
  background: `linear-gradient(160deg, #ffffff 0%, #fbf9fa 55%, ${tint(0.94)} 100%)`,
  border: "3px solid #ffffff",
  boxShadow: `0 20px 38px rgba(0,0,0,0.13), 0 4px 10px rgba(0,0,0,0.06), 0 0 0 1.5px rgba(0,0,0,0.04), inset 0 -8px 16px rgba(${C.softRgb},0.14)`,
});

const Dots = ({ w }: { w: number }) => (
  <div style={{ position: "absolute", left: w * 0.1, top: w * 0.075, display: "flex", gap: w * 0.03 }}>
    {[0, 1, 2].map((i) => <div key={i} style={{ width: w * 0.045, height: w * 0.045, borderRadius: 99, background: "#9a9ca5" }} />)}
  </div>
);

/** Typed bars: each grows from the left after the one before; the caret stands at the growing end. */
function TypedBars({ w, x0, y0, rows, start, t, caretH }: { w: number; x0: number; y0: number; rows: [number, string][]; start: number; t: number; caretH: number }) {
  const bar = w * 0.072;
  const gap = w * 0.06;
  const each = 0.24;
  const done = t >= start + rows.length * each + 0.1;
  const grown = rows.map((_, i) => easeOut((t - start - i * each) / each));
  // The caret stands at the end of the last bar that has started.
  const last = grown.reduce((k, p, i) => (p > 0 ? i : k), -1);
  const caretX = last < 0 ? x0 : x0 + rows[last]![0] * w * grown[last]!;
  const caretY = last < 0 ? y0 : y0 + last * (bar + gap);
  const els = rows.map(([f, colour], i) => (
    <div key={i} style={{ position: "absolute", left: x0, top: y0 + i * (bar + gap), height: bar, width: f * w * grown[i]!, borderRadius: 99, background: colour }} />
  ));
  const blink = done ? (Math.floor((t - start) * 2.4) % 2 === 0 ? 1 : 0.15) : 1;
  return (
    <>
      {els}
      {t >= start ? <div style={{ position: "absolute", left: caretX + w * 0.025, top: Math.min(caretY - caretH * 0.35, y0 - bar), width: Math.max(3, w * 0.018), height: caretH, borderRadius: 3, background: C.red, opacity: blink }} /> : null}
    </>
  );
}

/** Points of the chart line (viewBox 100 x 70) and the point/angle at a share of its length. */
const CHART = [[12, 60], [32, 44], [47, 50], [80, 20]] as const;
function along(p: number): { x: number; y: number; a: number } {
  const seg = CHART.slice(1).map((b, i) => { const a = CHART[i]!; return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
  let left = seg.reduce((n, s) => n + s.len, 0) * clamp01(p);
  for (const s of seg) {
    if (left <= s.len || s === seg[seg.length - 1]) {
      const k = Math.min(1, left / s.len);
      return { x: s.a[0] + (s.b[0] - s.a[0]) * k, y: s.a[1] + (s.b[1] - s.a[1]) * k, a: Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) };
    }
    left -= s.len;
  }
  return { x: 80, y: 20, a: 0 };
}

function CardBody({ card, w, h, at, tick, t }: { card: CardKind; w: number; h: number; at: number; tick?: number; t: number }) {
  if (card === "menu") {
    return (
      <>
        <Dots w={w} />
        <TypedBars w={w * 0.74} x0={w * 0.1} y0={h * 0.34} start={at + 0.25} t={t} caretH={h * 0.62}
          rows={[[0.78, C.red], [0.5, "#a3a7b0"], [0.92, INK], [0.36, tint(0.3)]]} />
      </>
    );
  }
  if (card === "chart") {
    const p = easeOut((t - (tick ?? at + 0.3)) / 0.8);
    const tip = along(p);
    const lines = [0.3, 0.5, 0.7, 0.9];
    return (
      <>
        <Dots w={w} />
        <svg width={w} height={h} viewBox="0 0 100 70" preserveAspectRatio="none" style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          {lines.map((y, i) => <line key={i} x1={8} x2={92} y1={y * 70} y2={y * 70} stroke="#e2e2e7" strokeWidth={0.9} />)}
          <polyline points={CHART.map((q) => q.join(",")).join(" ")} fill="none" stroke={C.red} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
          {p > 0.02 ? (
            <g transform={`translate(${tip.x} ${tip.y}) rotate(${(tip.a * 180) / Math.PI})`}>
              <path d="M-7 -6 L2 0 L-7 6" fill="none" stroke={C.red} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : null}
        </svg>
      </>
    );
  }
  if (card === "doc") {
    // The page, its lines typing in, the bars beside it, then a pointer clicks the ring.
    const click = tick ?? at + 1.1;
    const come = easeOut((t - (click - 0.55)) / 0.5);
    const ring = clamp01((t - click) / 0.35);
    return (
      <>
        <Dots w={w} />
        <svg width={w * 0.34} height={w * 0.42} viewBox="0 0 40 50" style={{ position: "absolute", left: w * 0.1, top: h * 0.3, filter: "drop-shadow(0 5px 7px rgba(0,0,0,0.16))" }}>
          <path d="M3 3h24l10 10v34H3z" fill="#fff" stroke="#d3d4da" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M27 3v10h10z" fill={C.red} />
          {[20, 27, 34].map((y, i) => <path key={i} d={`M9 ${y}h${[18, 22, 13][i]}`} stroke="#9fa3ad" strokeWidth="3" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut((t - at - 0.3 - i * 0.15) / 0.3)} />)}
        </svg>
        <TypedBars w={w * 0.36} x0={w * 0.54} y0={h * 0.38} start={at + 0.4} t={t} caretH={0}
          rows={[[0.95, C.red], [0.7, C.red], [0.85, INK]]} />
        {ring > 0 && ring < 1 ? <div style={{ position: "absolute", left: w * 0.7 - w * 0.12 * (0.5 + ring), top: h * 0.78 - w * 0.12 * (0.5 + ring), width: w * 0.24 * (0.5 + ring), height: w * 0.24 * (0.5 + ring), borderRadius: 999, border: `${Math.max(2, w * 0.016)}px solid ${C.red}`, opacity: 1 - ring }} /> : null}
        {come > 0 ? <div style={{ position: "absolute", left: w * (0.7 + (1 - come) * 0.4), top: h * (0.76 + (1 - come) * 0.4), transform: `scale(${t >= click && t < click + 0.12 ? 0.85 : 1})`, transformOrigin: "0 0", filter: "drop-shadow(0 3px 4px rgba(0,0,0,0.3))" }}><Pointer size={w * 0.2} /></div> : null}
      </>
    );
  }
  const done = tick !== undefined && t >= tick;
  const pop = easeOut((t - at - 0.15) / 0.35);
  const wobble = Math.sin((t - at) * 9) * 8 * Math.max(0, 1 - (t - at - 0.3) / 0.6);
  return (
    <div style={{ display: "grid", placeItems: "center", height: "100%", position: "relative" }}>
      <div style={{ width: w * 0.5, height: w * 0.5, borderRadius: w * 0.15, background: `linear-gradient(160deg, ${tint(0.3)}, ${shade(0.06)})`, display: "grid", placeItems: "center", boxShadow: `0 12px 22px rgba(${C.rgb},0.3), inset 0 3px 0 rgba(255,255,255,0.35)`, transform: `scale(${pop}) rotate(${wobble}deg)` }}>
        <IconSvg name={card} size={w * 0.3} stroke={2.3} />
      </div>
      {done ? (
        <div style={{ position: "absolute", right: w * 0.08, top: w * 0.08, width: w * 0.22, height: w * 0.22, borderRadius: 99, background: C.red, border: "4px solid #fff", display: "grid", placeItems: "center", boxShadow: `0 6px 12px rgba(${C.rgb},0.4)`, transform: `scale(${easeOut((t - tick!) / 0.15)})` }}>
          <IconSvg name="check" size={w * 0.13} stroke={3.4} />
        </div>
      ) : null}
    </div>
  );
}

function Card({ el }: { el: Extract<StudioEl, { kind: "card" }> }) {
  const t = useT();
  const s = useSpring(el.at, 220, 13);
  const w = el.w ?? 260;
  const h = el.card === "chart" || el.card === "doc" || el.card === "menu" ? w * 0.8 : w;
  const bob = Math.sin((t - el.at) * 2.6) * 6;
  // Comes in quickly with a little blur, as the references' cards do.
  const blur = Math.max(0, 1 - (t - el.at) / 0.2) * 8;
  // The mouse presses it: a quick dip at the click, then a small bounce back.
  const press = el.tick === undefined ? 1 : t >= el.tick && t < el.tick + 0.1 ? 0.93 : 1 + 0.04 * Math.max(0, 1 - (t - el.tick - 0.1) / 0.25) * (t >= el.tick ? 1 : 0);
  return (
    <>
      <div style={centred(el.x, el.y + bob, { ...paper(), width: w, height: h, borderRadius: w * 0.11, transform: `translate(-50%, -50%) perspective(900px) rotateY(${Math.sin((t - el.at) * 1.4) * 7}deg) rotate(${el.tilt ?? 0}deg) scale(${s * press})`, overflow: "hidden", ...(blur > 0.3 ? { filter: `blur(${blur}px)` } : {}) })}>
        <CardBody card={el.card} w={w} h={h} at={el.at} tick={el.tick} t={t} />
      </div>
      {el.text && el.tick !== undefined ? <CardTyping text={el.text} x={el.x} y={el.y + bob + h / 2 + 46} w={w} tilt={el.tilt ?? 0} at={el.tick} t={t} /> : null}
    </>
  );
}

/**
 * The word the card is about, typed in a white field under the card after the mouse clicked it: one
 * letter every CARD_TYPE_STEP_S (each with a tap sound, lib/studio-sounds.ts), a blinking caret, the
 * field growing with the word.
 */
function CardTyping({ text, x, y, w, tilt, at, t }: { text: string; x: number; y: number; w: number; tilt: number; at: number; t: number }) {
  const life = t - at;
  if (life < 0) return null;
  const letters = [...text.toUpperCase()];
  const shown = Math.min(letters.length, Math.floor(life / CARD_TYPE_STEP_S) + 1);
  const done = shown >= letters.length;
  const caret = !done || Math.floor(life * 2.2) % 2 === 0;
  const grow = backOut(clamp01(life / 0.25));
  const size = Math.max(26, Math.min(44, (w * 1.5) / Math.max(4, letters.length)));
  return (
    <div style={centred(x, y, { ...paper(), padding: `8px 18px`, borderRadius: 14, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap", transform: `translate(-50%, -50%) rotate(${tilt * 0.5}deg) scale(${grow})` })}>
      <span style={{ fontFamily: "Heavy", fontSize: size, color: INK, letterSpacing: 1 }}>{letters.slice(0, shown).join("")}</span>
      <span style={{ width: 4, height: size * 0.95, background: C.red, borderRadius: 2, opacity: caret ? 1 : 0 }} />
    </div>
  );
}

/** The heart of the pink reel: a red gradient heart with a small white heart inside. */
const HeartIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <defs><linearGradient id="heartRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={`${tint(0.33)}`} /><stop offset="1" stopColor={`${shade(0.1)}`} /></linearGradient></defs>
    <path d="M12 21s-8.5-5.2-8.5-11.4A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3C20.5 15.8 12 21 12 21z" fill="url(#heartRed)" />
    <path d="M12 16.2s-3.6-2.2-3.6-4.8A2 2 0 0 1 12 10.2a2 2 0 0 1 3.6 1.2c0 2.6-3.6 4.8-3.6 4.8z" fill="#fff" />
  </svg>
);

/** Line drawings of the small word icons (24 x 24, stroked). */
const WORD_ICON_PATHS: Record<WordIconName, ReactNode> = {
  clock: (<><circle cx="12" cy="12" r="8.5" /><path data-hand="1" d="M12 7.5V12l3.2 2" /></>),
  moon: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />,
  sun: (<><circle cx="12" cy="12" r="4" /><path data-rays="1" d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>),
  coin: (<><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7" /><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></>),
  house: ICON_PATHS.house,
  phone: (<><rect x="7" y="2.5" width="10" height="19" rx="2.2" /><path d="M10.5 18.5h3" /></>),
  heart: ICON_PATHS.heart,
  pulse: <path d="M2.5 12h4.5l2-5 3.5 10 2.5-6.5 1.5 1.5h5" />,
  food: (<><path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10" /><path d="M17 21V3c-2.2 1.2-3.5 3.8-3.5 7v3H17" /></>),
  drop: <path d="M12 3s-6.5 7.2-6.5 11.5a6.5 6.5 0 0 0 13 0C18.5 10.2 12 3 12 3z" />,
  bulb: (<><path d="M9 17.5h6M10 21h4" /><path d="M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1 1.6-1 3h-5c0-1.4-.2-2.4-1-3z" /></>),
  chart: (<><path d="M3.5 20.5h17" /><path d="M5 16l4.5-4.5 3.5 3 6.5-7" /><path d="M15 7.5h4.5V12" /></>),
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  fire: <path d="M12 21.5c-4 0-6.5-2.6-6.5-6.2 0-3.8 3-5.7 3.5-9.8 2.2 1.4 3.4 3.4 3.5 5.6 1-.9 1.6-2.2 1.7-3.6 2.6 2 4.3 4.6 4.3 7.8 0 3.6-2.5 6.2-6.5 6.2z" />,
  chat: <path d="M4 5.5h16v10.5H10l-4.5 3.5V16H4z" />,
  shield: (<><path d="M12 2.5l8 3v6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10v-6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>),
  book: (<><path d="M3.5 5.5c3-1.2 5.8-1 8.5.8v13.2c-2.7-1.8-5.5-2-8.5-.8z" /><path d="M20.5 5.5c-3-1.2-5.8-1-8.5.8v13.2c2.7-1.8 5.5-2 8.5-.8z" /></>),
  target: (<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>),
  plane: <path d="M21 3.5L3 10.5l7 2.5 2.5 7 8.5-16.5zM10 13l4.5-4.5" />,
  gift: (<><rect x="3.5" y="9" width="17" height="12" rx="1.5" /><path d="M2.5 9h19M12 9v12" /><path d="M12 9c-1.5-3.5-5.5-4.5-5.5-2S10 9 12 9c1.5-3.5 5.5-4.5 5.5-2S14 9 12 9z" /></>),
  check: ICON_PATHS.check,
  user: ICON_PATHS.user,
};

/**
 * A small icon for a thing said: the badge pops in (overshoot), the line drawing draws itself, a ring
 * ripples out once, then it floats, nods now and then (clock hands turn, sun rays spin, heart and
 * pulse beat), and shrinks away just before the part ends.
 */
function WordIcon({ el }: { el: Extract<StudioEl, { kind: "icon" }> }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0 || t > el.until + 0.2) return null;
  const pop = backOut(clamp01(life / 0.35));
  const leave = 1 - smooth(clamp01((t - (el.until - 0.2)) / 0.2));
  const draw = smooth(clamp01((life - 0.08) / 0.55));
  const ripple = clamp01(life / 0.7);
  const beat = el.icon === "heart" || el.icon === "pulse" ? 1 + 0.08 * Math.max(0, Math.sin(life * 7)) : 1;
  const nod = Math.sin(life * 2.4) * (life > 0.6 ? 6 : 0);
  const spin = el.icon === "sun" ? life * 40 : 0;
  const size = 92;
  return (
    <div style={centred(el.x, el.y + Math.sin(life * 2.1 + el.x) * 7, { width: size, height: size, transform: `translate(-50%, -50%) scale(${pop * leave * beat}) rotate(${nod}deg)` })}>
      {ripple < 1 ? <div style={{ position: "absolute", inset: -ripple * 34, borderRadius: 999, border: `3px solid ${C.red}`, opacity: (1 - ripple) * 0.6 }} /> : null}
      <div style={{ position: "absolute", inset: 0, borderRadius: 999, background: `linear-gradient(160deg, #ffffff, ${tint(0.92)})`, border: "3px solid #fff", boxShadow: `0 12px 24px rgba(${C.rgb},0.22), 0 4px 10px rgba(0,0,0,0.08)`, display: "grid", placeItems: "center" }}>
        <svg width={50} height={50} viewBox="0 0 24 24" fill="none" stroke={C.red} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${spin}deg)` }}>
          <g style={{ strokeDasharray: 90, strokeDashoffset: 90 * (1 - draw) }}>{WORD_ICON_PATHS[el.icon]}</g>
          {el.icon === "clock" ? <path d="M12 12l3.2 2" transform={`rotate(${life * 120} 12 12)`} /> : null}
        </svg>
      </div>
    </div>
  );
}

function Button({ el }: { el: Extract<StudioEl, { kind: "button" }> }) {
  const t = useT();
  const s = useSpring(el.at, 260, 12);
  const inner =
    el.icon === "heart" ? <HeartIcon size={50} />
    : el.icon === "play" ? <svg width={40} height={40} viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill={INK} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" /></svg>
    : el.icon === "plus" ? <MarkShape ch="+" red />
    : <IconSvg name={el.icon} size={44} color={C.red} stroke={2.6} />;
  return (
    <div style={centred(el.x, el.y + Math.sin((t - el.at) * 3) * 6, { width: 100, height: 100, borderRadius: 999, background: `linear-gradient(160deg, #ffffff, ${tint(0.93)})`, border: "3px solid #fff", boxShadow: `0 14px 28px rgba(${C.rgb},0.20), 0 4px 10px rgba(0,0,0,0.08)`, display: "grid", placeItems: "center", transform: `translate(-50%, -50%) scale(${s})` })}>
      {inner}
    </div>
  );
}

function People({ el }: { el: Extract<StudioEl, { kind: "people" }> }) {
  const a = useSpring(el.at, 220, 14);
  const b = useSpring(el.at + 0.25, 220, 13);
  const tones = ["#2b2b30", "#7a4b3a", "#c48a6a"];
  return (
    <>
      <div style={centred(el.x - 150, el.y, { ...glass(), display: "flex", padding: 8, borderRadius: 999, transform: `translate(-50%, -50%) scale(${a})` })}>
        {tones.map((c, i) => (
          <div key={i} style={{ width: 66, height: 66, borderRadius: 999, background: c, marginLeft: i ? -14 : 0, border: "4px solid #fff", display: "grid", placeItems: "center" }}>
            <IconSvg name="user" size={36} />
          </div>
        ))}
        <div style={{ width: 66, height: 66, borderRadius: 999, marginLeft: -14, border: `4px solid ${C.red}`, background: "#fff", display: "grid", placeItems: "center" }}>
          <IconSvg name="plus" size={34} color={C.red} stroke={3} />
        </div>
      </div>
      <div style={centred(el.x + 170, el.y, { background: C.red, color: "#fff", fontFamily: "PoppinsB", fontSize: 40, padding: "10px 30px", borderRadius: 999, whiteSpace: "nowrap", transform: `translate(-50%, -50%) rotate(-3deg) scale(${b})`, boxShadow: `0 12px 24px rgba(${C.rgb},0.35)` })}>
        {el.pill}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Bursts (from the red intro reel)
// ---------------------------------------------------------------------------

/** Glowing red pixel squares that flicker on and off. */
function Pixels({ el }: { el: Extract<StudioEl, { kind: "pixels" }> }) {
  const t = useT();
  const items = Array.from({ length: el.count }, (_, i) => {
    const on = el.at + random(`${el.seed}o${i}`) * 0.25;
    const len = 0.12 + random(`${el.seed}l${i}`) * 0.25;
    const size = 50 + Math.round(random(`${el.seed}s${i}`) * 3) * 25;
    const x = el.x + (random(`${el.seed}x${i}`) - 0.5) * el.spread * 2;
    const y = el.y + (random(`${el.seed}y${i}`) - 0.5) * el.spread * 1.4;
    return { on, len, size, x: Math.round(x / 25) * 25, y: Math.round(y / 25) * 25 };
  });
  return (
    <>
      {items.map((it, i) => {
        if (t < it.on || t > it.on + it.len) return null;
        const f = 1 - (t - it.on) / it.len;
        return <div key={i} style={centred(it.x, it.y, { width: it.size, height: it.size, background: `${tint(0.03)}`, opacity: 0.35 + 0.6 * f, boxShadow: `0 0 40px 14px rgba(${C.rgb},0.55)`, filter: "blur(1.5px)" })} />;
      })}
    </>
  );
}

/** A ring of red dots that grows and fades. */
function Ring({ el }: { el: Extract<StudioEl, { kind: "ring" }> }) {
  const t = useT();
  const p = clamp01((t - el.at) / 0.55);
  if (p <= 0 || p >= 1) return null;
  const rings = [0.82, 0.91, 1.0, 1.09];
  const r0 = el.r * (0.7 + 0.45 * easeOut(p));
  return (
    <>
      {rings.flatMap((k, ri) =>
        Array.from({ length: 64 }, (_, i) => {
          const a = (i / 64) * Math.PI * 2 + ri * 0.05;
          const size = 13 - Math.abs(ri - 1.5) * 3;
          return (
            <div key={`${ri}-${i}`} style={centred(el.x + Math.cos(a) * r0 * k, el.y + Math.sin(a) * r0 * k, { width: size, height: size, borderRadius: 3, background: `${tint(0.04)}`, opacity: (1 - p) * 0.9, boxShadow: `0 0 10px rgba(${C.rgb},0.6)` })} />
          );
        }),
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Bigger UI pieces
// ---------------------------------------------------------------------------

/** The pink reel's comment bar: glowing pink-white pill, red avatar, text, red round button. */
function Bar({ text, width, button, pressed }: { text: ReactNode; width: number; button: ReactNode; pressed?: number }) {
  return (
    <div style={{ ...bar(), width, height: 132, borderRadius: 999, display: "flex", alignItems: "center", gap: 22, padding: "0 20px" }}>
      <div style={{ width: 88, height: 88, flex: "none", borderRadius: 999, background: `linear-gradient(160deg, ${tint(0.28)}, ${shade(0.1)})`, border: `5px solid ${tint(0.8)}`, display: "grid", placeItems: "center" }}>
        <IconSvg name="user" size={50} stroke={2.4} color={ON_ACCENT} />
      </div>
      <div style={{ flex: 1, fontFamily: "PoppinsSB", fontSize: 46, color: INK, whiteSpace: "nowrap", overflow: "hidden" }}>{text}</div>
      <div style={{ width: 92, height: 92, flex: "none", borderRadius: 999, background: `linear-gradient(160deg, ${tint(0.12)}, ${shade(0.1)})`, display: "grid", placeItems: "center", boxShadow: `0 8px 16px rgba(${C.deepRgb},0.35)`, transform: `scale(${pressed ?? 1})` }}>{button}</div>
    </div>
  );
}

const SendIcon = () => (
  <svg width={46} height={46} viewBox="0 0 24 24"><path d="M3.5 11.5 20.5 4 14 20.5l-2.6-6.9z" fill={ON_ACCENT} stroke={ON_ACCENT} strokeWidth={1.4} strokeLinejoin="round" /></svg>
);

/** A small glass bubble with a red check badge ("I'll send it to you"). */
function Bubble({ text, s, x, y }: { text: string; s: number; x: number; y: number }) {
  return (
    <div style={centred(x, y, { display: "flex", alignItems: "center", gap: 14, transform: `translate(-50%, -50%) scale(${s})` })}>
      <div style={{ ...bar(), borderRadius: 999, padding: "16px 34px", fontFamily: "PoppinsSB", fontSize: 38, color: INK, whiteSpace: "nowrap" }}>{text}</div>
      <div style={{ width: 62, height: 62, borderRadius: 999, background: `linear-gradient(160deg, ${tint(0.12)}, ${shade(0.1)})`, border: "4px solid #fff", boxShadow: `0 8px 16px rgba(${C.deepRgb},0.35)`, display: "grid", placeItems: "center" }}>
        <IconSvg name="check" size={36} stroke={3.4} color={ON_ACCENT} />
      </div>
    </div>
  );
}

function Alert({ el }: { el: Extract<StudioEl, { kind: "alert" }> }) {
  const t = useT();
  const s = useSpring(el.at, 200, 15);
  const shown = Math.round(el.text.length * clamp01((t - el.at) / Math.max(0.1, el.typeEnd - el.at)));
  const caret = Math.floor(t * 3) % 2 === 0 && shown < el.text.length;
  return (
    <div style={centred(el.x, el.y, { transform: `translate(-50%, -50%) translateY(${(1 - s) * 80}px)`, opacity: Math.min(1, s * 1.5) })}>
      <Bar
        width={el.w}
        text={<>{el.text.slice(0, shown)}<span style={{ color: C.red, opacity: caret ? 1 : 0 }}>|</span></>}
        button={<svg width={40} height={40} viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" /></svg>}
      />
    </div>
  );
}

/** The comment-bar ending of the pink reel, used as a follow bar: typed, clicked, then a bubble. */
function Follow({ el }: { el: Extract<StudioEl, { kind: "follow" }> }) {
  const t = useT();
  const s = useSpring(el.at, 190, 16);
  const text = el.text;
  const shown = Math.round(text.length * clamp01((t - el.at - 0.15) / 0.5));
  const done = t >= el.clickAt;
  const press = t >= el.clickAt && t < el.clickAt + 0.12 ? 0.82 : 1;
  const travel = easeOut((t - (el.clickAt - 0.5)) / 0.45);
  const btnX = 540 + 400;
  const bubble = useSpring(el.clickAt + 0.12, 230, 14);
  return (
    <>
      {done ? <Bubble text="Following!" s={bubble} x={430} y={el.y - 140} /> : null}
      <div style={centred(540, el.y, { transform: `translate(-50%, -50%) translateY(${(1 - s) * 90}px)`, opacity: Math.min(1, s * 1.4) })}>
        <Bar
          width={920}
          text={<>{text.slice(0, shown)}<span style={{ color: C.red, opacity: !done && Math.floor(t * 3) % 2 === 0 ? 1 : 0 }}>|</span></>}
          button={done ? <IconSvg name="check" size={46} stroke={3.4} color={ON_ACCENT} /> : <SendIcon />}
          pressed={press}
        />
      </div>
      {t >= el.clickAt - 0.5 && t < el.clickAt + 0.6 ? (
        <svg style={{ position: "absolute", left: interpolate(travel, [0, 1], [btnX + 200, btnX - 6]), top: interpolate(travel, [0, 1], [el.y - 260, el.y - 6]), transform: `scale(${press})`, filter: `drop-shadow(0 6px 8px rgba(${C.deepRgb},0.35))` }} width={64} height={64} viewBox="0 0 24 24">
          <path d="M3 3l17 6.5-7.2 2.3L10.5 19z" fill={C.red} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}

function Pin({ el }: { el: Extract<StudioEl, { kind: "pin" }> }) {
  const t = useT();
  const s = useSpring(el.at, 170, 15);
  const drop = useSpring(el.at + 0.1, 260, 9);
  const p = easeOut((t - el.textAt) / 0.35);
  return (
    <div style={centred(el.x, el.y, { ...glass(), width: 760, height: 168, borderRadius: 999, display: "flex", alignItems: "center", gap: 26, padding: "0 26px", transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * s})`, opacity: Math.min(1, s * 1.5) })}>
      <div style={{ width: 118, height: 118, flex: "none", borderRadius: 999, background: C.red, display: "grid", placeItems: "center", transform: `translateY(${(1 - drop) * -160}px)` }}>
        <IconSvg name="pin" size={70} />
      </div>
      <div style={{ clipPath: `inset(-20% ${(1 - p) * 100}% -20% 0)` }}>
        <div style={{ fontFamily: "Wide", fontSize: 50, color: INK, lineHeight: 1.05 }}>{el.text}</div>
        <div style={{ fontFamily: "PoppinsSB", fontSize: 32, color: GREY }}>{el.sub}</div>
      </div>
    </div>
  );
}

function Calendar({ el }: { el: Extract<StudioEl, { kind: "calendar" }> }) {
  const t = useT();
  const s = useSpring(el.at, 180, 16);
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div style={centred(el.x, el.y, { ...glass(), width: 920, padding: 20, borderRadius: 40, display: "flex", justifyContent: "space-between", transform: `translate(-50%, -50%) translateY(${(1 - s) * 70}px)`, opacity: Math.min(1, s * 1.4) })}>
      {days.map((d, i) => {
        const on = t >= el.at + 0.25 + i * 0.07;
        return <div key={i} style={{ width: 108, height: 112, borderRadius: 26, display: "grid", placeItems: "center", background: on ? C.red : "#f1f1f4", color: on ? "#fff" : INK, fontFamily: "PoppinsB", fontSize: 40 }}>{d}</div>;
      })}
    </div>
  );
}




/** Initials of a name ("Brian Chesky" → "BC"). */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** One tilted 3D card per person named (the founders cards of the approved sample, any names). */
function Names({ el }: { el: Extract<StudioEl, { kind: "names" }> }) {
  return (
    <>
      {el.items.map((it, i) => (
        <NameCard key={i} it={it} i={i} />
      ))}
    </>
  );
}

function NameCard({ it, i }: { it: Extract<StudioEl, { kind: "names" }>["items"][number]; i: number }) {
  const t = useT();
  const s = useSpring(it.at, 150, 15);
  const float = Math.sin(t * 2 + i) * 6;
  const fill = i % 2 === 0 ? `linear-gradient(160deg, #3a3a42, ${INK})` : `linear-gradient(160deg, rgba(${C.rgb},0.75), ${C.red})`;
  return (
    <div
      style={centred(it.x, it.y + float, {
        ...glass(),
        width: 300,
        height: 380,
        borderRadius: 34,
        padding: 22,
        transform: `translate(-50%, -50%) perspective(1200px) rotateY(${it.side * -20}deg) rotateX(8deg) rotate(${it.side * 5}deg) translateX(${(1 - s) * it.side * 620}px)`,
        opacity: Math.min(1, s * 1.6),
      })}
    >
      <div style={{ height: 210, borderRadius: 22, background: fill, display: "grid", placeItems: "center", color: "#fff", fontFamily: "Wide", fontSize: 92 }}>{initials(it.name)}</div>
      <div style={{ fontFamily: "Wide", fontSize: it.name.length > 14 ? 28 : 34, color: INK, marginTop: 20, lineHeight: 1.05, overflowWrap: "anywhere" }}>{it.name}</div>
    </div>
  );
}

function Glow({ el }: { el: Extract<StudioEl, { kind: "glow" }> }) {
  const t = useT();
  const p = easeOut((t - el.at) / 0.5);
  return (
    <div style={centred(el.x, el.y, { width: el.r * 2, height: el.r * 2, borderRadius: 999, background: `radial-gradient(circle, rgba(${C.softRgb},0.2) 0%, rgba(${C.softRgb},0.08) 45%, rgba(${C.softRgb},0) 70%)`, opacity: p, transform: `translate(-50%, -50%) scale(${0.7 + 0.3 * p})` })} />
  );
}


// ---------------------------------------------------------------------------
// Pieces copied from the two reference reels
// ---------------------------------------------------------------------------

/** A stock clip or photo by its label; a clip shorter than the block loops. */
/**
 * A drawn post for the phone feed when a line about a phone has too few clips ("design:<word>"): a
 * brand-colour tile with the word, a play button and soft shapes, so the phone still scrolls.
 */
function DesignTile({ text, style }: { text: string; style: CSSProperties }) {
  const t = useT();
  const n = [...text].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const angle = 140 + (n % 5) * 20;
  return (
    <div style={{ ...style, position: "relative", overflow: "hidden", background: `linear-gradient(${angle}deg, ${tint(0.12)}, ${C.deep})`, display: "grid", placeItems: "center" }}>
      <div style={{ position: "absolute", width: "70%", aspectRatio: "1", borderRadius: 999, background: "rgba(255,255,255,0.14)", left: `${-20 + (n % 30)}%`, top: `${-15 + Math.sin(t * 0.8 + n) * 6}%` }} />
      <div style={{ position: "absolute", width: "45%", aspectRatio: "1", borderRadius: 999, background: "rgba(255,255,255,0.10)", right: "-12%", bottom: `${-8 + Math.cos(t * 0.7 + n) * 6}%` }} />
      <div style={{ position: "relative", textAlign: "center", color: "#fff", fontFamily: "Heavy", fontSize: 44, lineHeight: 1.05, padding: "0 10%", textShadow: "0 4px 12px rgba(0,0,0,0.35)", wordBreak: "break-word" }}>
        {text.toUpperCase()}
      </div>
      <div style={{ position: "absolute", left: "50%", top: "72%", width: 54, height: 54, marginLeft: -27, borderRadius: 99, background: "rgba(255,255,255,0.9)", display: "grid", placeItems: "center" }}>
        <div style={{ width: 0, height: 0, marginLeft: 5, borderTop: "11px solid transparent", borderBottom: "11px solid transparent", borderLeft: `18px solid ${C.deep}` }} />
      </div>
    </div>
  );
}

function Media({ src, style }: { src: string; style: CSSProperties }) {
  const { fps } = useVideoConfig();
  if (src.startsWith("design:")) return <DesignTile text={src.slice(7)} style={style} />;
  const m = MEDIA[src] ?? { src, duration_s: 0 };
  if (m.still || /\.(jpe?g|png|webp)$/i.test(m.src)) return <Img src={staticFile(m.src)} style={style} />;
  const video = <OffthreadVideo src={staticFile(m.src)} muted style={style} />;
  return m.duration_s > 0.5 ? <RemotionLoop durationInFrames={Math.max(1, Math.floor(m.duration_s * fps) - 1)} layout="none">{video}</RemotionLoop> : video;
}

/** Real pictures that fly in and keep turning slowly in 3D around the speaker (pink reel). */
function Photos({ el }: { el: Extract<StudioEl, { kind: "photos" }> }) {
  const { fps } = useVideoConfig();
  return (
    <>
      {el.items.map((it, i) => (
        <Sequence key={i} from={Math.round(it.at * fps)} layout="none">
          <Photo it={it} i={i} at={it.at} />
        </Sequence>
      ))}
    </>
  );
}

function Photo({ it, i, at }: { it: Extract<StudioEl, { kind: "photos" }>["items"][number]; i: number; at: number }) {
  const t = useT() + at; // inside the Sequence the clock starts at 0
  const s = useSpring(0, 150, 14);
  const dir = it.from === "left" ? -1 : it.from === "right" ? 1 : 0;
  const life = t - at;
  const sway = Math.sin(life * 1.7 + i * 1.3);
  const rotY = (1 - s) * dir * 160 + sway * 16;
  const rotX = Math.cos(life * 1.3 + i) * 7;
  return (
    <div
      style={centred(it.x + (1 - s) * dir * 700, it.y + (it.from === "top" ? (1 - s) * -900 : 0) + Math.sin(life * 2 + i) * 9, {
        width: it.w,
        height: it.h,
        padding: 8,
        borderRadius: 30,
        background: "#fff",
        boxShadow: "0 30px 50px rgba(0,0,0,0.28), 0 8px 16px rgba(0,0,0,0.12)",
        transform: `translate(-50%, -50%) perspective(1100px) rotateY(${rotY}deg) rotateX(${rotX}deg) rotate(${it.tilt + sway * 2}deg)`,
        opacity: Math.min(1, s * 1.5),
        ...(dir !== 0 && s < 0.95 ? { filter: mb((1 - s) * 44, 0) } : it.from === "top" && s < 0.95 ? { filter: mb(0, (1 - s) * 44) } : {}),
      })}
    >
      <Media src={it.src} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 23 }} />
    </div>
  );
}

/** Two tilted phone screens on a grid, with tags and a red 3D "? next" key (red reel). */
function Collage({ el }: { el: Extract<StudioEl, { kind: "collage" }> }) {
  const { fps } = useVideoConfig();
  return (
    <Sequence from={Math.round(el.at * fps)} layout="none">
      <CollageInner el={el} />
    </Sequence>
  );
}

function CollageInner({ el }: { el: Extract<StudioEl, { kind: "collage" }> }) {
  const life = useT();
  const s = useSpring(0, 120, 15);
  const s2 = useSpring(0.15, 120, 15);
  const nk = useSpring(el.nextAt - el.at, 260, 10);
  const grid: CSSProperties = {
    backgroundColor: "#fafafa",
    backgroundImage: "linear-gradient(#d9d9de 2px, transparent 2px), linear-gradient(90deg, #d9d9de 2px, transparent 2px)",
    backgroundSize: "56px 56px",
  };
  // Fly off at the end: towards the camera, blurred and fading (the brown-chair reel's exit).
  const off = el.out === undefined ? 0 : clamp01((life - (el.out - el.at - 0.28)) / 0.28);
  const phone = (k: number, side: -1 | 1, m: { src: string; tag: string; feed?: string[] }, w: number, h: number, dx: number, dy: number) => (
    <div
      style={centred(el.x + dx * (1 + off * 0.6), el.y + dy + (1 - k) * -700, {
        filter: [k < 0.97 ? mb(0, Math.abs(1 - k) * 60) : undefined, off > 0 ? `blur(${off * 18}px)` : undefined].filter(Boolean).join(" ") || undefined,
        opacity: 1 - off,
        width: w,
        height: h,
        borderRadius: 34,
        padding: 14,
        background: "linear-gradient(160deg, #f4f4f6, #cfcfd5)",
        boxShadow: "0 40px 60px rgba(0,0,0,0.30), inset 0 0 0 3px #fff",
        transform: `translate(-50%, -50%) perspective(1300px) rotateY(${side * 20 + Math.sin(life * 1.2) * 4}deg) rotateX(14deg) rotate(${side * -4}deg) scale(${1 + off * 0.9})`,
      })}
    >
      <div style={{ ...grid, width: "100%", height: "100%", borderRadius: 24, overflow: "hidden", position: "relative", display: "grid", placeItems: "center" }}>
        {m.feed ? (
          // A reels feed (the brown-chair reel): tall playing tiles, swiped up one at a time, a short
          // pause on each; the feed smears up while it moves. Each tile has a heart and a count.
          (() => {
            const tileH = h * 0.62;
            const step = 1.0;
            const n = Math.floor(life / step);
            const k = smooth(clamp01((life - n * step) / 0.32));
            const kb = smooth(clamp01((life - 1 / 30 - n * step) / 0.32));
            const pos = n + k;
            const speed = Math.abs(k - kb) * 30 * (tileH + 24);
            const loop = (tileH + 24) * m.feed.length;
            const tiles = [...m.feed, ...m.feed, ...m.feed];
            return (
              <div style={{ position: "absolute", left: "11%", width: "78%", top: (h - 28 - tileH) / 2 - 24, transform: `translateY(${-((pos * (tileH + 24)) % loop)}px)`, filter: mb(0, speed * 0.02) }}>
                {tiles.map((src, j) => (
                  <div key={j} style={{ position: "relative", width: "100%", height: tileH, marginTop: 24, borderRadius: 18, overflow: "hidden", boxShadow: "0 14px 26px rgba(0,0,0,0.22)" }}>
                    <Media src={src} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 62%, rgba(0,0,0,0.55) 100%)" }} />
                    <div style={{ position: "absolute", right: 10, bottom: 54, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, color: "#fff", fontFamily: "PoppinsB", fontSize: 16 }}>
                      <svg width={30} height={28} viewBox="0 0 24 22"><path d="M12 21 C 5 15, 1 11.5, 1 7 C 1 3.6, 3.6 1, 6.8 1 C 9 1, 10.9 2.2, 12 4 C 13.1 2.2, 15 1, 17.2 1 C 20.4 1, 23 3.6, 23 7 C 23 11.5, 19 15, 12 21 Z" fill={j % 3 === 0 ? C.red : "#fff"} /></svg>
                      {["12.4K", "8.1K", "21K", "5.6K"][j % 4]}
                    </div>
                    <div style={{ position: "absolute", left: 10, bottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 26, height: 26, borderRadius: 99, background: tint(0.2), border: "2px solid #fff" }} />
                      <div style={{ width: 70, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.85)" }} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })()
        ) : (
          <div style={{ width: "74%", height: "58%", borderRadius: 18, overflow: "hidden", boxShadow: "0 14px 26px rgba(0,0,0,0.22)" }}>
            <Media src={m.src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.03 + life * 0.03})` }} />
          </div>
        )}
        <div style={{ position: "absolute", top: 20, left: side === -1 ? 20 : undefined, right: side === 1 ? 20 : undefined, background: C.red, color: "#fff", fontFamily: "Heavy", fontSize: 30, padding: "4px 14px", borderRadius: 6, border: "3px solid #fff", boxShadow: "0 6px 12px rgba(0,0,0,0.25)" }}>
          {m.tag}
        </div>
      </div>
    </div>
  );
  return (
    <>
      {phone(s, -1, el.a, 330, 470, -170, 60)}
      {phone(s2, 1, el.b, 380, 560, 120, -20)}
      <div
        style={centred(el.x + 340, el.y + 170, {
          width: 130,
          height: 130,
          borderRadius: 20,
          background: `linear-gradient(160deg, ${tint(0.18)}, ${C.deep})`,
          boxShadow: `0 10px 0 ${shade(0.55)}, 0 24px 34px rgba(0,0,0,0.35), inset 0 3px 0 rgba(255,255,255,0.35)`,
          color: "#fff",
          textAlign: "center",
          transform: `translate(-50%, -50%) rotate(-8deg) scale(${nk})`,
        })}
      >
        <div style={{ fontFamily: "Heavy", fontSize: 72, lineHeight: "84px" }}>?</div>
        <div style={{ fontFamily: "Heavy", fontSize: 30, lineHeight: "28px" }}>next</div>
      </div>
    </>
  );
}

/** "a motion / graphics / video editor": small plain words around one big deep-red word (red reel). */
function Stack({ el }: { el: Extract<StudioEl, { kind: "stack" }> }) {
  const t = useT();
  const a = easeOut((t - el.at) / 0.3);
  const b = easeOut((t - el.at - 0.15) / 0.3);
  const c = easeOut((t - el.at - 0.35) / 0.3);
  const fill: CSSProperties = { backgroundImage: `linear-gradient(180deg, ${tint(0.02)} 0%, ${shade(0.28)} 60%, ${shade(0.42)} 100%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" };
  return (
    <div style={centred(el.x, el.y, { textAlign: "center", whiteSpace: "nowrap" })}>
      <div style={{ fontFamily: "Plain", fontSize: el.size * 0.3, ...loose(), opacity: a, transform: `translateY(${(1 - a) * 20}px)`, marginBottom: -el.size * 0.12 }}>{el.top}</div>
      <div style={{ fontFamily: "Heavy", fontSize: el.size, lineHeight: 1, letterSpacing: -el.size * 0.02, opacity: b, transform: `scale(${1.3 - 0.3 * b})`, filter: `blur(${(1 - b) * 12}px) drop-shadow(1.5px 1.5px 0 ${shade(0.56)}) drop-shadow(1.5px 1.5px 0 ${shade(0.62)}) drop-shadow(0 14px 18px rgba(${C.deepRgb},0.3))` }}>
        <span style={fill}>{el.main}</span>
      </div>
      <div style={{ fontFamily: "Plain", fontSize: el.size * 0.24, ...loose(), opacity: c, marginTop: -el.size * 0.06 }}>{el.under}</div>
    </div>
  );
}

/** Retro red title with a dark outline and glow; a computer mouse on a red cable (red reel). */
function Retro({ el }: { el: Extract<StudioEl, { kind: "retro" }> }) {
  const t = useT();
  const letters = [...el.text];
  const m = el.mouseAt === undefined ? 0 : easeOut((t - el.mouseAt) / 0.45);
  return (
    <>
      <div style={centred(el.x, el.y, { fontFamily: "Retro", fontSize: el.size, letterSpacing: 2, whiteSpace: "nowrap", filter: `drop-shadow(0 0 2px #fff) drop-shadow(3px 4px 0 ${shade(0.62)}) drop-shadow(0 0 18px rgba(${C.rgb},0.45))` })}>
        {letters.map((ch, i) => {
          // Written by the mouse: a letter appears as the mouse passes its place (same easing as the mouse).
          const on = el.writeUntil === undefined ? el.at + i * 0.03 : el.at + (el.writeUntil - el.at) * unsmooth((i + 0.35) / letters.length);
          const written = el.writeUntil !== undefined;
          const flick = written ? 1 : t < on + 0.12 ? (Math.floor((t - on) * 40) % 2 === 0 ? 0.25 : 1) : 1;
          const pop = written ? 1 + 0.4 * (1 - easeOut((t - on) / 0.18)) : 1;
          return (
            <span key={i} style={{ display: "inline-block", opacity: t < on ? 0 : flick, transform: pop !== 1 ? `scale(${pop}) translateY(${(pop - 1) * -30}px)` : undefined, backgroundImage: `linear-gradient(180deg, ${tint(0.3)}, ${shade(0.05)} 55%, ${shade(0.28)})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", WebkitTextStroke: `2px ${shade(0.5)}` }}>
              {ch === " " ? " " : ch}
            </span>
          );
        })}
      </div>
      {el.mouseAt !== undefined && t >= el.mouseAt ? (
        <>
          <svg style={{ position: "absolute", left: 0, top: 0 }} width={1080} height={1920}>
            <path d={`M ${el.x + 60} ${el.y + 70} C ${el.x + 200} ${el.y + 150}, ${el.x + 300} ${el.y + 60}, ${el.x + 380} ${el.y + 110}`} fill="none" stroke={C.red} strokeWidth={9} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - m} style={{ filter: `drop-shadow(0 0 8px rgba(${C.rgb},0.6))` }} />
          </svg>
          <svg style={{ position: "absolute", left: el.x + 360, top: el.y + 70, transform: `rotate(-35deg) scale(${m})`, filter: "drop-shadow(0 10px 12px rgba(0,0,0,0.35))" }} width={92} height={130} viewBox="0 0 46 65">
            <defs>
              <linearGradient id="mouseBody" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f2f2f4" />
                <stop offset="1" stopColor="#9c9ca4" />
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="42" height="61" rx="21" fill="url(#mouseBody)" stroke="#3a3a40" strokeWidth="2.5" />
            <path d="M23 2 V26 M2 26 H44" stroke="#3a3a40" strokeWidth="2.5" />
            <rect x="20" y="9" width="6" height="11" rx="3" fill={C.red} />
          </svg>
        </>
      ) : null}
    </>
  );
}

/**
 * The 3D mouse (17 Dec 2026, the brown-chair reel): a black arrow with a thickness under it, a white
 * edge and a light left side. It leans and tips with its speed, smears along the way it moves, and its
 * shadow falls further while it flies and comes close when it presses.
 */
const Cursor3D = ({ size }: { size: number }) => (
  <svg width={size} height={size * 1.25} viewBox="0 0 24 30" style={{ overflow: "visible" }}>
    <defs>
      <linearGradient id="cursorFace" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4b4b53" />
        <stop offset="0.55" stopColor="#141418" />
        <stop offset="1" stopColor="#050507" />
      </linearGradient>
    </defs>
    <path d="M3 2 L3 22 L8.2 17.4 L11.6 25 L14.6 23.6 L11.2 16.2 L18.5 16 Z" transform="translate(1.3 1.6)" fill="#000" opacity={0.85} />
    <path d="M3 2 L3 22 L8.2 17.4 L11.6 25 L14.6 23.6 L11.2 16.2 L18.5 16 Z" fill="url(#cursorFace)" stroke="#fff" strokeWidth={1.3} strokeLinejoin="round" />
    <path d="M4.3 5 L4.3 18.5" stroke="rgba(255,255,255,0.4)" strokeWidth={0.9} strokeLinecap="round" />
  </svg>
);

/** A point on a smooth curve through the given points (Catmull-Rom), u from 0 to 1. */
function curveAt(pts: [number, number][], u: number): [number, number] {
  if (pts.length === 1) return pts[0]!;
  const n = pts.length - 1;
  const f = clamp01(u) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  const p0 = pts[Math.max(0, i - 1)]!;
  const p1 = pts[i]!;
  const p2 = pts[i + 1]!;
  const p3 = pts[Math.min(n, i + 2)]!;
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (-a + 3 * b - 3 * c + d) * k * k * k);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}

/** Two points become a gentle arc (a hand never moves a mouse in a straight line). */
function bent(path: [number, number][]): [number, number][] {
  if (path.length !== 2) return path;
  const [[x0, y0], [x1, y1]] = path as [[number, number], [number, number]];
  const len = Math.hypot(x1 - x0, y1 - y0);
  const side = x1 >= x0 ? -1 : 1;
  const mx = (x0 + x1) / 2 + ((-(y1 - y0)) / Math.max(1, len)) * len * 0.18 * side;
  const my = (y0 + y1) / 2 + ((x1 - x0) / Math.max(1, len)) * len * 0.18 * side;
  return [path[0]!, [mx, my], path[1]!];
}

/** The 3D mouse at (x, y), moving by (vx, vy) px per second, pressed or not. */
function MouseAt({ x, y, vx, vy, pressed, opacity }: { x: number; y: number; vx: number; vy: number; pressed: boolean; opacity: number }) {
  const speed = Math.hypot(vx, vy);
  const lift = Math.min(1, speed / 2500);
  const lean = Math.max(-22, Math.min(22, vx * 0.012));
  const tipX = Math.max(-35, Math.min(35, vy * 0.02));
  const tipY = Math.max(-35, Math.min(35, -vx * 0.02));
  const shadow = pressed ? "drop-shadow(2px 4px 3px rgba(0,0,0,0.35))" : `drop-shadow(${6 + lift * 16}px ${10 + lift * 26}px ${8 + lift * 10}px rgba(0,0,0,${0.32 - lift * 0.12}))`;
  const smear = mb(vx * 0.012, vy * 0.012);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity, transform: `perspective(420px) rotateX(${tipX}deg) rotateY(${tipY}deg) rotate(${lean}deg) scale(${pressed ? 0.84 : 1 + lift * 0.12})`, transformOrigin: "8% 5%", filter: [shadow, smear].filter(Boolean).join(" ") }}>
      <Cursor3D size={78} />
    </div>
  );
}

/** The mouse's place along its curve at time t (it starts and stops softly), and its speed. */
function along3d(path: [number, number][], from: number, to: number, t: number) {
  const pts = bent(path);
  const at = (q: number) => curveAt(pts, smooth((q - from) / Math.max(0.05, to - from)));
  const [x, y] = at(t);
  const [px, py] = at(t - 1 / 30);
  return { x, y, vx: (x - px) * 30, vy: (y - py) * 30 };
}

/** An arrow pointer that flies along a curve and clicks (a ripple and a press). */
function PointerMove({ el }: { el: Extract<StudioEl, { kind: "pointer" }> }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0 || life > el.dur) return null;
  const { x, y, vx, vy } = along3d(el.path, el.at, el.at + el.dur * 0.85, t);
  const click = el.clicks.find((c) => t >= c && t < c + 0.35);
  const pressed = click !== undefined && t < click + 0.1;
  const ripple = click === undefined ? 0 : (t - click) / 0.35;
  return (
    <>
      {click !== undefined ? <div style={centred(x + 6, y + 6, { width: 40 + ripple * 120, height: 40 + ripple * 120, borderRadius: 999, border: `5px solid ${C.red}`, opacity: 1 - ripple })} /> : null}
      <MouseAt x={x} y={y} vx={vx} vy={vy} pressed={pressed} opacity={Math.min(1, life * 6, (el.dur - life) * 6)} />
    </>
  );
}

/** Red sparks flying out of a point, then gone (0.4 s). */
function Sparks({ x, y, at, t }: { x: number; y: number; at: number; t: number }) {
  const p = (t - at) / 0.4;
  if (p < 0 || p > 1) return null;
  const e = easeOut(p);
  return (
    <svg style={{ position: "absolute", left: x - 140, top: y - 140, overflow: "visible" }} width={280} height={280}>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (-70 + i * 22) * (Math.PI / 180);
        const r0 = 22 + e * 70;
        const r1 = r0 + 26 * (1 - e) + 6;
        return <line key={i} x1={140 + Math.cos(a) * r0} y1={140 + Math.sin(a) * r0} x2={140 + Math.cos(a) * r1} y2={140 + Math.sin(a) * r1} stroke={C.red} strokeWidth={7 * (1 - e) + 2} strokeLinecap="round" opacity={1 - p * 0.8} />;
      })}
      {[0, 1, 2].map((i) => <circle key={`d${i}`} cx={140 + Math.cos(0.6 + i * 1.7) * (30 + e * 110)} cy={140 + Math.sin(0.6 + i * 1.7) * (30 + e * 110) + e * e * 40} r={7 * (1 - p)} fill={C.red} />)}
    </svg>
  );
}

function Drag({ el }: { el: Extract<StudioEl, { kind: "drag" }> }) {
  const t = useT();
  if (t < el.at) return null;
  const [x0, y] = el.path[el.path.length - 1]!;
  const leaveAt = el.releaseAt + 0.55;
  if (t > leaveAt + 0.3) return null;
  let m: { x: number; y: number; vx: number; vy: number };
  if (t < el.pressAt) m = along3d(el.path, el.at, el.pressAt - 0.04, t);
  else if (t < el.releaseAt) {
    const k = smooth((t - el.pressAt) / (el.releaseAt - el.pressAt));
    const kb = smooth((t - 1 / 30 - el.pressAt) / (el.releaseAt - el.pressAt));
    m = { x: x0 + (el.x1 - x0) * k, y, vx: (el.x1 - x0) * (k - kb) * 30, vy: 0 };
  } else {
    // After letting go it drifts up and away.
    const k = easeOut((t - el.releaseAt) / 0.8);
    m = { x: el.x1 + 40 * k, y: y - 70 * k, vx: 0, vy: 0 };
  }
  const pressed = t >= el.pressAt && t < el.releaseAt;
  return (
    <>
      <Sparks x={el.x1 + 10} y={y} at={el.releaseAt} t={t} />
      <MouseAt x={m.x} y={m.y} vx={m.vx} vy={m.vy} pressed={pressed} opacity={Math.min(1, (t - el.at) * 6, (leaveAt + 0.3 - t) / 0.3)} />
    </>
  );
}

/**
 * Two glowing red strands twisting round the speaker like a DNA ribbon, travelling UP the body from the
 * legs to the head and on through the word above it (the red reel, "a motion graphics"). Each strand is
 * thick and bright where it is near the camera and thin and dim where it is at the back; the back half
 * is drawn behind the cut-out speaker, the front half over them. The ends taper and fade.
 */
function Helix({ el, side }: { el: Extract<StudioEl, { kind: "helix" }>; side: "back" | "front" }) {
  const t = useT();
  const travel = Math.max(0.8, el.out - el.at);
  const life = t - el.at;
  if (life < 0 || life > travel + 0.05) return null;
  const p = smooth(life / travel);
  const span = el.bottom - el.top;
  const len = span * 0.62;
  // The window's top end: from the bottom of the body to just past the top (the word).
  const head = el.bottom - (span + len) * p;
  const wave = el.amp * 3.4;
  const N = 70;
  const segs: ReactNode[] = [];
  for (const ph of [0, Math.PI]) {
    let prev: { x: number; y: number } | undefined;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const y = head + len * u;
      const phi = ((y - el.top) / wave) * Math.PI * 2 + life * 4.2 + ph;
      // Wider round the middle of the body, narrower at the ends (it wraps a body, not a pole).
      const reach = 0.75 + 0.25 * Math.sin(clamp01((y - el.top) / span) * Math.PI);
      const x = el.x + Math.sin(phi) * el.amp * reach;
      const z = Math.cos(phi);
      const pt = { x, y };
      if (prev) {
        const taper = Math.sin(u * Math.PI);
        const edge = clamp01((y - el.top + 40) / 120) * clamp01((el.bottom + 40 - y) / 120);
        const near = (z + 1) / 2;
        const show = taper * edge;
        if (show > 0.02 && (z >= 0) === (side === "front")) {
          const w = (3 + 11 * near) * (0.35 + 0.65 * taper);
          segs.push(
            <line key={`${ph}-${i}`} x1={prev.x} y1={prev.y} x2={x} y2={y} stroke={C.red} strokeWidth={w} strokeLinecap="round" opacity={(0.35 + 0.65 * near) * show} />,
          );
          if (near > 0.55)
            segs.push(<line key={`c${ph}-${i}`} x1={prev.x} y1={prev.y} x2={x} y2={y} stroke={tint(0.6)} strokeWidth={w * 0.32} strokeLinecap="round" opacity={(near - 0.55) * 2 * show} />);
        }
      }
      prev = pt;
    }
  }
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 6px rgba(${C.rgb},1)) drop-shadow(0 0 22px rgba(${C.rgb},0.7))` }} width={1080} height={1920}>
      {segs}
    </svg>
  );
}

/** A ring made of glowing pixel squares on a grid (red reel). */
function PixelRing({ el }: { el: Extract<StudioEl, { kind: "pixelRing" }> }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0 || life > 1.1) return null;
  const grow = 0.75 + 0.3 * easeOut(life / 0.5);
  const fade = life < 0.7 ? 1 : 1 - (life - 0.7) / 0.4;
  const cell = 26;
  const cells: ReactNode[] = [];
  const R = el.r * grow;
  for (let gx = -R - el.band; gx <= R + el.band; gx += cell)
    for (let gy = -R - el.band; gy <= R + el.band; gy += cell) {
      const d = Math.hypot(gx, gy);
      const k = 1 - Math.abs(d - R) / el.band;
      if (k <= 0) continue;
      const size = cell * (0.35 + 0.6 * k);
      cells.push(<div key={`${gx}-${gy}`} style={centred(el.x + gx, el.y + gy, { width: size, height: size, background: `${tint(0.04)}`, opacity: fade * (0.25 + 0.5 * k), borderRadius: 2 })} />);
    }
  return <div style={{ position: "absolute", inset: 0, filter: `drop-shadow(0 0 10px rgba(${C.rgb},0.7))` }}>{cells}</div>;
}

/** Red pixel grids rising from the bottom corners, as a cut (red reel). */
function PixelCorners({ el }: { el: Extract<StudioEl, { kind: "pixelCorners" }> }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0 || life > el.dur) return null;
  const h = Math.sin((life / el.dur) * Math.PI);
  const cell = 22;
  const cells: ReactNode[] = [];
  for (const side of [-1, 1])
    for (let cx = 0; cx < 260; cx += cell)
      for (let cy = 0; cy < 520 * h; cy += cell) {
        const k = 1 - cy / (520 * h) - cx / 300;
        if (k <= 0.05) continue;
        const x = side === -1 ? cx : 1080 - cx;
        cells.push(<div key={`${side}-${cx}-${cy}`} style={{ position: "absolute", left: x - cell / 2, top: 1920 - cy - cell, width: cell - 4, height: cell - 4, background: `${shade(0.05)}`, opacity: Math.min(1, k * 1.4) }} />);
      }
  return <div style={{ position: "absolute", inset: 0, filter: `drop-shadow(0 0 6px rgba(${C.rgb},0.6))` }}>{cells}</div>;
}


/** A soft flat pink disc behind the speaker's head (pink reel, "EVERYONE'S"). */
function Disc({ el }: { el: Extract<StudioEl, { kind: "disc" }> }) {
  const t = useT();
  const s = easeOut((t - el.at) / 0.4);
  return <div style={centred(el.x, el.y, { width: el.r * 2, height: el.r * 2, borderRadius: 999, background: `radial-gradient(circle, ${tint(0.75)} 0%, ${tint(0.8)} 55%, rgba(${C.softRgb},0) 72%)`, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * s})`, opacity: s })} />;
}

/** Four reel cards around the speaker: each spins in on the spot (blurred while turning), then rocks gently. */
// ---------------------------------------------------------------------------
// Looks (lib/studio-looks.ts, owner 18 Dec 2026): the other ways each block can come, all as full as
// the first. One set per video; StudioReel sets TEMPO and BIG_FONT once per render, like C.
// ---------------------------------------------------------------------------

/** How long moves take this video (a slow speaker gets slower moves). */
let TEMPO = 1;
/** The big words' letters this video. */
let BIG_FONT = "Wide";
const FONT_OF: Record<FontLook, string> = { archivo: "Wide", anton: "Anton", barlow: "HeavyItalic" };

type Ring = { cx: number; cy: number; rx: number; ry: number; hw?: number };
type Pose = { x: number; y: number; z: number; scale: number; rotY: number; rotZ: number; done: number };
type ReelItem = Extract<StudioEl, { kind: "reels" }>["items"][number];

/** Where a reel card is `life` seconds after it starts, in this video's card look. z: 1 = at the camera, -1 = behind the head. */
function cardPose(motion: CardLook, it: ReelItem, i: number, life: number, ring: Ring | undefined): Pose {
  const side = it.x < 540 ? -1 : 1;
  if (motion === "clock" && ring) {
    // The owner's choice (18 Dec 2026, "C5"): a circle in FRONT of the speaker round the head, like a
    // clock's hands, all the same way. Once round, slowing down, and it STOPS ON THE CIRCLE round the
    // head (owner: "gol ghoom kar wahi pe ruk jayein"), where it floats gently (MotionCard adds the
    // float once `done` is 1). Never behind the head.
    // Not fast (owner: "jaldi na ghoomay, normal ghoomay"): about 2.4 s for a whole round, slow at the
    // start and the end. A short part turns it only part of the way (`fly` seconds, `turn` of a round,
    // from the layout, which already left time for the stay), at the same speed.
    const FLY = it.fly !== undefined ? it.fly : 2.4 * TEMPO;
    const turn = it.turn ?? 1;
    const p = clamp01(life / FLY);
    const k = 0.5 - 0.5 * Math.cos(Math.PI * p);
    // The card's stop is ON the circle (the layout put it there): it ends where it started its round.
    const c = clockCircle(ring);
    const end = Math.atan2((it.y - ring.cy) / (it.y < ring.cy ? c.rUp : c.rDown), (it.x - ring.cx) / c.r);
    const th = end - (1 - k) * Math.PI * 2 * turn;
    const now = onClock(ring, c, th);
    // A last small step onto its exact place (the layout may have kept it inside the frame).
    const land = smooth((p - 0.85) / 0.15);
    return {
      x: now.x + (it.x - now.x) * land,
      y: now.y + (it.y - now.y) * land,
      z: 1,
      scale: CLOCK_CARD_SCALE * (0.78 + 0.22 * k),
      rotY: 0,
      // Straight all the way (owner, 19 Dec 2026): no wobble on the way, no tilt at the stop.
      rotZ: 0,
      done: p,
    };
  }
  if ((motion === "orbit" || motion === "wheel") && ring) {
    if (motion === "orbit") {
      const o = orbitAt(it, ring, life);
      return { x: o.x, y: o.y, z: o.z, scale: 0.5 + 0.5 * ((o.z + 1) / 2), rotY: (1 - o.land) * -Math.cos(o.th) * 38, rotZ: it.tilt * o.land, done: o.p };
    }
    // A carousel round the head: the cards stand on a flat ring, turn with it (edge-on at the sides),
    // slow down and step off it into their places.
    const FLY = 1.25 * TEMPO;
    const p = clamp01(life / FLY);
    const k = easeOut(p);
    // The ring is centred on the head (lib/studio-layout.ts headRing): front below the chin, back above the hair.
    const cy = ring.cy;
    const end = side < 0 ? Math.PI * 0.82 : Math.PI * 0.18;
    const th = end + (it.dir ?? 1) * (1 - k) * Math.PI * 2.2;
    const land = smooth((p - 0.6) / 0.4);
    const rx = ring.rx * 1.05;
    const ringX = ring.cx + rx * Math.cos(th);
    const ringY = cy + ring.ry * Math.sin(th);
    const z = Math.sin(th) * (1 - land) + land;
    return {
      x: ringX + (it.x - ringX) * land,
      y: ringY + (it.y - ringY) * land,
      z,
      scale: 0.55 + 0.45 * ((z + 1) / 2),
      rotY: (1 - land) * ((th * 180) / Math.PI - 90),
      rotZ: it.tilt * land,
      done: p,
    };
  }
  if ((motion === "halo" || motion === "spiral") && ring) {
    // halo: a tilted ring a little above the head, the other way round, one and a half turns.
    // spiral: out from behind the head, widening, almost two turns. Both slow down and land.
    const halo = motion === "halo";
    const FLY = (halo ? 1.3 : 1.45) * TEMPO;
    const p = clamp01(life / FLY);
    const k = easeOut(p);
    const turns = halo ? 1.5 : 1.85;
    const dir = (it.dir ?? 1) * (halo ? -1 : 1);
    const end = side < 0 ? Math.PI * 0.85 : Math.PI * 0.15;
    const th = end - dir * (1 - k) * Math.PI * 2 * turns;
    const grow = halo ? 1.05 : 0.25 + 0.8 * k;
    const tilt = halo ? (i % 2 === 0 ? 1 : -1) * 0.3 : 0;
    const X = ring.rx * grow * Math.cos(th);
    const Y = ring.ry * grow * Math.sin(th);
    const cy = ring.cy;
    const ringX = ring.cx + X * Math.cos(tilt) - Y * Math.sin(tilt);
    const ringY = cy + X * Math.sin(tilt) + Y * Math.cos(tilt);
    const land = smooth((p - 0.6) / 0.4);
    const z = Math.sin(th) * (1 - land) + land;
    return {
      x: ringX + (it.x - ringX) * land,
      y: ringY + (it.y - ringY) * land,
      z,
      scale: (halo ? 0.5 : 0.4 + 0.15 * k) + 0.5 * ((z + 1) / 2),
      rotY: (1 - land) * -Math.cos(th) * 40,
      rotZ: it.tilt * land + (1 - land) * ((tilt * 180) / Math.PI),
      done: p,
    };
  }
  if (motion === "stack") {
    // Each card drops from above the frame, turning, lands in its place with a squash and settles.
    const FALL = 0.55 * TEMPO;
    const p = clamp01(life / FALL);
    const b = backOut(p);
    return { x: it.x + side * (1 - p) * 60, y: -280 + (it.y + 280) * b, z: 1, scale: 1 + (p >= 1 ? 0.06 * Math.sin(clamp01((life - FALL) / 0.25) * Math.PI) : 0), rotY: 0, rotZ: it.tilt + (1 - p) * side * 35, done: clamp01(life / (FALL + 0.25)) };
  }
  if (motion === "fan") {
    // All come out of one point under the frame on a curve and open like a hand of cards.
    const FLY = 0.7 * TEMPO;
    const p = clamp01(life / FLY);
    const k = easeOut(p);
    const sx = 540;
    const sy = 2050;
    const cx = it.x;
    const cy = 2050 - (2050 - it.y) * 0.2;
    const x = (1 - k) * (1 - k) * sx + 2 * (1 - k) * k * cx + k * k * it.x;
    const y = (1 - k) * (1 - k) * sy + 2 * (1 - k) * k * cy + k * k * it.y;
    return { x, y, z: 1, scale: 0.45 + 0.55 * backOut(p), rotY: 0, rotZ: it.tilt + (1 - k) * side * -50, done: p };
  }
  // edges (and anything else): in from its own side of the frame, fast, turned, then settles.
  const FLY = 0.5 * TEMPO;
  const p = clamp01(life / FLY);
  const k = backOut(p);
  const from = side < 0 ? -320 : 1400;
  return { x: from + (it.x - from) * k, y: it.y - 140 * (1 - easeOut(p)), z: 1, scale: 1.25 - 0.25 * easeOut(p), rotY: (1 - easeOut(p)) * side * -55, rotZ: it.tilt * easeOut(p), done: p };
}

/** A reel card in a look that travels: blurred along its path, hidden by the head while behind it, floats once landed. */
function MotionCard({ it, i, w, h, ring, motion, side }: { it: ReelItem; i: number; w: number; h: number; ring: Ring | undefined; motion: CardLook; side: "back" | "front" }) {
  const life = useT();
  const now = cardPose(motion, it, i, life, ring);
  if ((now.z >= 0) !== (side === "front")) return null;
  const before = cardPose(motion, it, i, life - 1 / 30, ring);
  const vx = now.x - before.x;
  const vy = now.y - before.y;
  const near = (now.z + 1) / 2;
  const floatY = now.done >= 1 ? Math.sin(life * 1.6 + i * 1.7) * 8 : 0;
  // The clock circle's stop: the card floats up and down only, straight (owner, 19 Dec 2026).
  const depthBlur = (1 - near) * 4;
  const filter = [mb(Math.min(40, Math.abs(vx) * 0.55), Math.min(40, Math.abs(vy) * 0.55)), depthBlur > 0.4 ? `blur(${depthBlur.toFixed(1)}px)` : undefined].filter(Boolean).join(" ") || undefined;
  return (
    <div
      style={centred(now.x, now.y + floatY, {
        width: w,
        height: h,
        transform: `translate(-50%, -50%) perspective(1000px) rotateY(${now.rotY}deg) rotate(${now.rotZ}deg) scale(${now.scale})`,
        filter,
        opacity: Math.min(1, life * 7) * (0.75 + 0.25 * near),
      })}
    >
      <ReelFace it={it} w={w} h={h} life={life} />
    </div>
  );
}

// --- Big word landings ------------------------------------------------------

/** The big word's letters as they land in this video's way. `fill` is the tone's paint. */
function BigLetters({ el, fill }: { el: Extract<StudioEl, { kind: "big" }>; fill: CSSProperties }) {
  const t = useT();
  const life = t - el.at;
  const letters = [...el.text];
  // flap is no longer used (owner, 19 Dec 2026): a saved video with it lands as drop.
  const entry: WordLook = el.entry === "flap" ? "drop" : (el.entry ?? "rise");
  if (entry === "stamp") {
    // The whole word comes down from the camera, hits, and the hit shakes it.
    const p = clamp01(life / (0.24 * TEMPO));
    const hit = life - 0.24 * TEMPO;
    const shake = hit > 0 && hit < 0.3 ? Math.sin(hit * 90) * (1 - hit / 0.3) * 9 : 0;
    return (
      <span style={{ display: "inline-block", transform: `translate(${shake}px, ${shake * 0.4}px) scale(${2.6 - 1.6 * easeOut(p)})`, opacity: Math.min(1, p * 3), filter: p < 0.98 ? `blur(${(1 - p) * 14}px)` : undefined }}>
        {letters.map((ch, i) => <span key={i} style={{ ...fill, display: "inline-block" }}>{ch === " " ? "\u00a0" : ch}</span>)}
      </span>
    );
  }
  return (
    <>
      {letters.map((ch, i) => {
        const at = life - i * 0.045 * TEMPO;
        if (entry === "drop") {
          // Each letter falls from above, a little later than the one before, and bounces.
          const p = clamp01(at / (0.34 * TEMPO));
          const b = backOut(p);
          const fall = (1 - b) * -el.size * 1.6;
          return (
            <span key={i} style={{ ...fill, display: "inline-block", opacity: Math.min(1, p * 4), transform: `translateY(${fall}px)`, filter: p < 0.95 ? mb(0, (1 - p) * 36) : undefined }}>
              {ch === " " ? "\u00a0" : ch}
            </span>
          );
        }
        // rise (the first look): each letter pops in from a little to the right, blurred.
        const p = easeOut(at / (0.22 * TEMPO));
        return (
          <span key={i} style={{ ...fill, display: "inline-block", opacity: p, transform: `scale(${1.5 - 0.5 * p}) translate(${(1 - p) * 60}px, ${(1 - p) * -24}px)`, filter: p < 0.97 ? mb((1 - p) * 40, (1 - p) * 6) : undefined }}>
            {ch === " " ? "\u00a0" : ch}
          </span>
        );
      })}
    </>
  );
}

/** The thick 3D word (look "extrude"): layers of the deep colour behind the face of the word, turning into place. */
function ExtrudedWord({ el, fill, style }: { el: Extract<StudioEl, { kind: "big" }>; fill: CSSProperties; style: CSSProperties }) {
  const t = useT();
  const p = easeOut((t - el.at) / (0.55 * TEMPO));
  const turnY = (1 - p) * 38 + Math.sin(t * 0.9) * 3;
  const turnX = (1 - p) * 22;
  const depth = 14;
  return (
    <div style={{ ...style, transform: `perspective(1400px) rotateY(${turnY}deg) rotateX(${turnX}deg) scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 3), transformStyle: "preserve-3d" }}>
      {Array.from({ length: depth }, (_, k) => (
        <div key={k} style={{ position: "absolute", inset: 0, color: mixHex(C.deep, "#000000", 0.1 + (k / depth) * 0.35), transform: `translate(${(k + 1) * 1.6}px, ${(k + 1) * 2.1}px)` }}>
          {el.text}
        </div>
      ))}
      <div style={{ position: "relative" }}>
        <span style={{ ...fill, display: "inline-block" }}>{el.text}</span>
      </div>
    </div>
  );
}

// --- The other helix looks -------------------------------------------------

/** Up the body: where the travelling line's top end is at `p` (0..1), from below the body to above the top. */
const helixHead = (el: Extract<StudioEl, { kind: "helix" }>, p: number, len: number) => el.bottom - (el.bottom - el.top + len) * p;
const helixEdge = (el: Extract<StudioEl, { kind: "helix" }>, y: number) => clamp01((y - el.top + 40) / 120) * clamp01((el.bottom + 40 - y) / 120);

/** A wide band twisting up the body (one ribbon, its face catching the light as it turns). */
function HelixRibbon({ el, side }: { el: Extract<StudioEl, { kind: "helix" }>; side: "back" | "front" }) {
  const t = useT();
  const travel = Math.max(0.8, el.out - el.at);
  const life = t - el.at;
  if (life < 0 || life > travel + 0.05) return null;
  const span = el.bottom - el.top;
  const len = span * 0.7;
  const head = helixHead(el, smooth(life / travel), len);
  const wave = el.amp * 3.8;
  const N = 60;
  const quads: ReactNode[] = [];
  let prev: { a: [number, number]; b: [number, number] } | undefined;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const y = head + len * u;
    const phi = ((y - el.top) / wave) * Math.PI * 2 + life * 3.6;
    const x = el.x + Math.sin(phi) * el.amp;
    const z = Math.cos(phi);
    const half = 26 * (0.35 + 0.65 * Math.abs(z)) * Math.sin(u * Math.PI);
    const cur = { a: [x, y - half] as [number, number], b: [x, y + half] as [number, number] };
    if (prev) {
      const show = helixEdge(el, y);
      if (show > 0.02 && (z >= 0) === (side === "front")) {
        const light = 0.45 + 0.55 * Math.abs(z);
        quads.push(
          <polygon key={i} points={`${prev.a.join(",")} ${cur.a.join(",")} ${cur.b.join(",")} ${prev.b.join(",")}`} fill={z >= 0 ? mixHex(C.red, "#ffffff", 0.25 * light) : C.deep} opacity={(z >= 0 ? 0.95 : 0.55) * show} />,
        );
      }
    }
    prev = cur;
  }
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 8px rgba(${C.rgb},0.8)) drop-shadow(0 0 22px rgba(${C.rgb},0.45))` }} width={1080} height={1920}>
      {quads}
    </svg>
  );
}

/** A tilted ring round the speaker, like Saturn's, rising from the chest to the head while a bright spark runs round it. */
function HelixSaturn({ el, side }: { el: Extract<StudioEl, { kind: "helix" }>; side: "back" | "front" }) {
  const t = useT();
  const travel = Math.max(0.8, el.out - el.at);
  const life = t - el.at;
  if (life < 0 || life > travel + 0.25) return null;
  const p = smooth(life / travel);
  const grow = easeOut(life / 0.35);
  const fade = life > travel ? 1 - (life - travel) / 0.25 : 1;
  const cy = el.bottom - (el.bottom - (el.top + 0.25 * (el.bottom - el.top))) * p;
  const R = el.amp * 2.3 * (0.4 + 0.6 * grow);
  const r = el.amp * 0.5 * (0.4 + 0.6 * grow);
  const tilt = (-14 * Math.PI) / 180;
  const spark = life * 7;
  const N = 90;
  const segs: ReactNode[] = [];
  let prev: [number, number] | undefined;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * Math.PI * 2;
    const lx = R * Math.cos(th);
    const ly = r * Math.sin(th);
    const x = el.x + lx * Math.cos(tilt) - ly * Math.sin(tilt);
    const y = cy + lx * Math.sin(tilt) + ly * Math.cos(tilt);
    const z = Math.sin(th);
    if (prev && (z >= 0) === (side === "front")) {
      const d = Math.abs(((th - spark) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      const hot = clamp01(1 - d / 1.4);
      segs.push(<line key={i} x1={prev[0]} y1={prev[1]} x2={x} y2={y} stroke={hot > 0.6 ? tint(0.55) : C.red} strokeWidth={(z >= 0 ? 7 : 3.5) + hot * 6} strokeLinecap="round" opacity={(z >= 0 ? 0.9 : 0.45) * fade * (0.55 + 0.45 * hot)} />);
    }
    prev = [x, y];
  }
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 6px rgba(${C.rgb},1)) drop-shadow(0 0 20px rgba(${C.rgb},0.6))` }} width={1080} height={1920}>
      {segs}
    </svg>
  );
}

/** A bolt of light that cracks up the body (it flickers, a white-hot core in the brand colour's glow). In front only. */
function HelixLightning({ el, side }: { el: Extract<StudioEl, { kind: "helix" }>; side: "back" | "front" }) {
  const frame = useCurrentFrame();
  const t = useT();
  const travel = Math.max(0.6, el.out - el.at);
  const life = t - el.at;
  if (side === "back" || life < 0 || life > travel + 0.2) return null;
  const p = easeOut(life / (travel * 0.55));
  const fade = life > travel ? 1 - (life - travel) / 0.2 : 1;
  const flick = Math.floor(frame / 3);
  const N = 22;
  const pts: string[] = [];
  const tipY = el.bottom - (el.bottom - el.top) * p;
  for (let i = 0; i <= N; i++) {
    const y = el.bottom - ((el.bottom - el.top) * i) / N;
    if (y < tipY) break;
    const rnd = Math.sin(i * 12.9898 + flick * 78.233) * 43758.5453;
    const off = ((rnd - Math.floor(rnd)) - 0.5) * el.amp * 1.1;
    pts.push(`${(el.x + off + Math.sin(i * 0.7) * el.amp * 0.35).toFixed(1)},${y.toFixed(1)}`);
  }
  if (pts.length < 2) return null;
  const blink = 0.75 + 0.25 * Math.sin(frame * 2.3);
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, opacity: fade * blink, filter: `drop-shadow(0 0 8px rgba(${C.rgb},1)) drop-shadow(0 0 26px rgba(${C.rgb},0.8))` }} width={1080} height={1920}>
      <polyline points={pts.join(" ")} fill="none" stroke={C.red} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
      <polyline points={pts.join(" ")} fill="none" stroke="#ffffff" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** A bright spark that spirals up round the body, leaving a glowing tail that thins and fades. */
function HelixComet({ el, side }: { el: Extract<StudioEl, { kind: "helix" }>; side: "back" | "front" }) {
  const t = useT();
  const travel = Math.max(0.8, el.out - el.at);
  const life = t - el.at;
  if (life < 0 || life > travel + 0.4) return null;
  const at = (q: number) => {
    const k = smooth(clamp01(q / travel));
    const y = el.bottom - (el.bottom - el.top) * k;
    const phi = k * Math.PI * 2 * 2.2;
    return { x: el.x + Math.sin(phi) * el.amp * (0.8 + 0.2 * Math.sin(k * Math.PI)), y, z: Math.cos(phi) };
  };
  const TAIL = 0.45;
  const N = 40;
  const segs: ReactNode[] = [];
  let prev = at(life - TAIL);
  for (let i = 1; i <= N; i++) {
    const q = life - TAIL + (TAIL * i) / N;
    if (q < 0) {
      prev = at(q);
      continue;
    }
    const cur = at(Math.min(q, travel));
    const k = i / N;
    if ((cur.z >= 0) === (side === "front")) {
      const near = (cur.z + 1) / 2;
      segs.push(<line key={i} x1={prev.x} y1={prev.y} x2={cur.x} y2={cur.y} stroke={k > 0.85 ? "#ffffff" : C.red} strokeWidth={(2 + 12 * k) * (0.5 + 0.5 * near)} strokeLinecap="round" opacity={k * (0.4 + 0.6 * near)} />);
    }
    prev = cur;
  }
  const head = at(Math.min(life, travel));
  const showHead = life <= travel && (head.z >= 0) === (side === "front");
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 7px rgba(${C.rgb},1)) drop-shadow(0 0 24px rgba(${C.rgb},0.7))` }} width={1080} height={1920}>
      {segs}
      {showHead ? <circle cx={head.x} cy={head.y} r={11} fill="#ffffff" /> : null}
    </svg>
  );
}

// --- Cuts drawn over the picture -------------------------------------------

/** The cut looks that are drawn over the whole picture, about half a second round the cut. */
function CutFx({ cuts }: { cuts: NonNullable<StudioReelProps["cuts"]> }) {
  const t = useT();
  const frame = useCurrentFrame();
  const cut = cuts.find((c) => Math.abs(t - c.at) < 0.4);
  if (!cut) return null;
  const d = t - cut.at; // < 0: covering, > 0: uncovering
  const k = clamp01((d + 0.28) / 0.56); // 0 → 1 over the cut
  switch (cut.kind) {
    case "ink": {
      // A drop of the brand colour grows from one corner over everything, then opens from the middle.
      if (Math.abs(d) > 0.3) return null;
      const r = d < 0 ? easeOut((d + 0.3) / 0.3) * 2300 : 2300;
      const hole = d < 0 ? 0 : easeOut(d / 0.3) * 1500;
      return (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 15% 85%, ${C.red} 0px, ${C.red} ${r * 0.9}px, transparent ${r}px)`,
            WebkitMaskImage: hole > 0 ? `radial-gradient(circle at 50% 42%, transparent ${hole}px, black ${hole + 60}px)` : undefined,
            maskImage: hole > 0 ? `radial-gradient(circle at 50% 42%, transparent ${hole}px, black ${hole + 60}px)` : undefined,
          }}
        />
      );
    }
    case "tear": {
      // A sheet of paper with a torn edge slides down over the picture and on, out of the frame.
      if (Math.abs(d) > 0.3) return null;
      const y = -1980 + easeOut((d + 0.3) / 0.6) * 3900;
      const pts = Array.from({ length: 28 }, (_, i) => `${(i / 27) * 1080},${1960 + Math.sin(i * 7.3) * 22 + Math.sin(i * 2.1) * 14}`).join(" ");
      return (
        <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0 }}>
          <g transform={`translate(0 ${y})`} style={{ filter: "drop-shadow(0 18px 22px rgba(0,0,0,0.28))" }}>
            <polygon points={`0,0 1080,0 ${pts.split(" ").reverse().join(" ")}`} fill="#f6f4ef" />
            <polygon points={`0,40 1080,40 1080,64 0,64`} fill={C.red} opacity={0.9} />
          </g>
        </svg>
      );
    }
    case "wipe": {
      // A slanted band in the brand colour (a thin white one ahead of it) sweeps across.
      const x = -1500 + easeOut(k) * 3300;
      return (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <div style={{ position: "absolute", top: -200, height: 2400, left: x, width: 1300, background: C.red, transform: "skewX(-18deg)" }} />
          <div style={{ position: "absolute", top: -200, height: 2400, left: x + 1320, width: 60, background: "#fff", transform: "skewX(-18deg)", opacity: 0.9 }} />
        </AbsoluteFill>
      );
    }
    case "leak": {
      // A warm light leak washes across the frame.
      const x = -40 + k * 140;
      const strength = Math.sin(k * Math.PI);
      return (
        <AbsoluteFill
          style={{
            mixBlendMode: "screen",
            opacity: strength,
            background: `radial-gradient(ellipse 60% 45% at ${x}% 35%, rgba(255,190,120,0.95) 0%, rgba(255,120,90,0.55) 40%, rgba(255,80,120,0) 75%), radial-gradient(ellipse 40% 30% at ${100 - x}% 80%, rgba(${C.softRgb},0.7) 0%, rgba(${C.softRgb},0) 70%)`,
          }}
        />
      );
    }
    case "glitch": {
      // Bars of the picture's colours jump sideways for a few frames.
      if (Math.abs(d) > 0.2) return null;
      const bars = Array.from({ length: 7 }, (_, i) => {
        const rnd = Math.sin((i + 1) * 91.7 + frame * 13.1) * 9999;
        const f = rnd - Math.floor(rnd);
        return <div key={i} style={{ position: "absolute", left: (f - 0.5) * 300, right: (0.5 - f) * 300, top: f * 1850, height: 20 + f * 90, background: i % 2 ? `rgba(${C.rgb},0.55)` : "rgba(0,230,255,0.35)", mixBlendMode: "multiply" }} />;
      });
      return <AbsoluteFill>{bars}</AbsoluteFill>;
    }
  }
}

/** The glitch cut also splits the picture's colours and shakes it (applied to the whole picture). */
function glitchAt(cuts: StudioReelProps["cuts"], t: number, frame: number): { filter?: string; x: number } {
  const cut = (cuts ?? []).find((c) => c.kind === "glitch" && Math.abs(t - c.at) < 0.2);
  if (!cut) return { x: 0 };
  const rnd = Math.sin(frame * 47.3) * 9999;
  const f = rnd - Math.floor(rnd) - 0.5;
  return { filter: `drop-shadow(8px 0 0 rgba(255,0,60,0.65)) drop-shadow(-8px 0 0 rgba(0,220,255,0.65))`, x: f * 40 };
}

// --- Texture behind the speaker ---------------------------------------------

/** A texture over the plain backgrounds: film grain, a moving grid, halftone dots or soft colour blobs. */
function Texture({ kind, t, light }: { kind: TextureLook; t: number; light: boolean }) {
  const frame = useCurrentFrame();
  const ink = light ? "rgba(255,255,255,0.10)" : "rgba(17,17,20,0.06)";
  switch (kind) {
    case "grain":
      return (
        <AbsoluteFill style={{ opacity: 0.16, mixBlendMode: "multiply" }}>
          <svg width={1080} height={1920}>
            <filter id="studio-grain">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 9} />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width={1080} height={1920} filter="url(#studio-grain)" />
          </svg>
        </AbsoluteFill>
      );
    case "grid":
      return <AbsoluteFill style={{ backgroundImage: `linear-gradient(${ink} 2px, transparent 2px), linear-gradient(90deg, ${ink} 2px, transparent 2px)`, backgroundSize: "90px 90px", backgroundPosition: `0 ${(t * 14) % 90}px`, WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, black 30%, transparent 85%)", maskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, black 30%, transparent 85%)" }} />;
    case "dots":
      return <AbsoluteFill style={{ backgroundImage: `radial-gradient(rgba(${C.rgb},0.22) 3.5px, transparent 4px)`, backgroundSize: "34px 34px", WebkitMaskImage: "linear-gradient(200deg, transparent 35%, black 100%)", maskImage: "linear-gradient(200deg, transparent 35%, black 100%)" }} />;
    case "mesh":
      return (
        <AbsoluteFill style={{ filter: "blur(70px)", opacity: 0.55 }}>
          <div style={{ position: "absolute", width: 700, height: 700, borderRadius: 999, background: tint(0.55), left: 60 + Math.sin(t * 0.4) * 120, top: 120 + Math.cos(t * 0.33) * 90 }} />
          <div style={{ position: "absolute", width: 620, height: 620, borderRadius: 999, background: "#ffffff", left: 480 + Math.cos(t * 0.36) * 110, top: 700 + Math.sin(t * 0.29) * 120 }} />
          <div style={{ position: "absolute", width: 560, height: 560, borderRadius: 999, background: mixHex(C.red, "#ffd2a8", 0.55), left: 260 + Math.sin(t * 0.27) * 140, top: 1260 + Math.cos(t * 0.31) * 80 }} />
        </AbsoluteFill>
      );
    default:
      return null;
  }
}

function Reels({ el, side }: { el: Extract<StudioEl, { kind: "reels" }>; side: "back" | "front" }) {
  const { fps } = useVideoConfig();
  // The look decides how the cards come; the ones that pass behind the head need the ring (the cut-out).
  const motion = el.motion ?? (el.orbit ? "orbit" : "spin");
  return (
    <>
      {el.items.map((it, i) => (
        <Sequence key={i} from={Math.round(it.at * fps)} layout="none">
          {motion === "spin" || ((motion === "orbit" || motion === "wheel") && !el.orbit) ? (
            side === "front" ? <ReelCard it={it} i={i} w={el.w} h={el.h} /> : null
          ) : motion === "orbit" && el.orbit ? (
            <OrbitCard it={it} i={i} w={el.w} h={el.h} o={el.orbit} side={side} />
          ) : (
            <MotionCard it={it} i={i} w={el.w} h={el.h} ring={el.orbit} motion={motion} side={side} />
          )}
        </Sequence>
      ))}
    </>
  );
}

/** Where an orbiting card is `life` seconds after it starts: once round the head, then into its place. */
function orbitAt(it: { x: number; y: number; dir?: 1 | -1 }, o: { cx: number; cy: number; rx: number; ry: number }, life: number) {
  const FLY = 1.05;
  const p = clamp01(life / FLY);
  const k = easeOut(p);
  const fx = (it.x - o.cx) / o.rx;
  const fy = (it.y - o.cy) / o.ry;
  const end = Math.atan2(fy, fx);
  const th = end - (it.dir ?? 1) * (1 - k) * Math.PI * 2;
  const land = smooth((p - 0.55) / 0.45);
  const r = 1 + (Math.hypot(fx, fy) - 1) * land;
  const z = Math.sin(th) * (1 - land) + land; // 1 = right at the camera, -1 = behind the head
  return { x: o.cx + o.rx * r * Math.cos(th), y: o.cy + o.ry * r * Math.sin(th), z, th, land, p };
}

/**
 * A reel card that flies once round the speaker's head (the reference reels' cards round the head):
 * small, soft and hidden by the head while it passes behind, big and sharp in front, blurred along
 * its path while it moves fast, then it settles into its place with a small bounce and floats.
 */
function OrbitCard({ it, i, w, h, o, side }: { it: Extract<StudioEl, { kind: "reels" }>["items"][number]; i: number; w: number; h: number; o: { cx: number; cy: number; rx: number; ry: number }; side: "back" | "front" }) {
  const life = useT();
  const now = orbitAt(it, o, life);
  if ((now.z >= 0) !== (side === "front")) return null;
  const before = orbitAt(it, o, life - 1 / 30);
  const vx = now.x - before.x;
  const vy = now.y - before.y;
  const near = (now.z + 1) / 2;
  const bounce = now.p >= 1 ? 1 + 0.05 * Math.sin(clamp01((life - 1.05) / 0.4) * Math.PI) : 1;
  const scale = (0.5 + 0.5 * near) * bounce;
  const floatY = now.p >= 1 ? Math.sin((life - 1.05) * 1.6 + i * 1.7) * 8 : 0;
  const turn = (1 - now.land) * -Math.cos(now.th) * 38;
  const depthBlur = (1 - near) * 4;
  const filter = [mb(Math.min(40, Math.abs(vx) * 0.55), Math.min(40, Math.abs(vy) * 0.55)), depthBlur > 0.4 ? `blur(${depthBlur.toFixed(1)}px)` : undefined].filter(Boolean).join(" ") || undefined;
  return (
    <div
      style={centred(now.x, now.y + floatY, {
        width: w,
        height: h,
        transform: `translate(-50%, -50%) perspective(1000px) rotateY(${turn}deg) rotate(${it.tilt * now.land}deg) scale(${scale})`,
        filter,
        opacity: Math.min(1, life * 7) * (0.75 + 0.25 * near),
      })}
    >
      <ReelFace it={it} w={w} h={h} life={life} />
    </div>
  );
}

function ReelCard({ it, i, w, h }: { it: Extract<StudioEl, { kind: "reels" }>["items"][number]; i: number; w: number; h: number }) {
  const life = useT();
  const SPIN = 0.5;
  const p = clamp01(life / SPIN);
  const k = 1 - Math.pow(1 - p, 3); // fast start, soft landing
  const turn = (1 - k) * (it.dir ?? 1) * 540; // one and a half turns
  const speed = p < 1 ? 3 * Math.pow(1 - p, 2) : 0; // how fast it is turning now
  const rockY = p < 1 ? 0 : Math.sin((life - SPIN) * 1.6 + i * 1.7) * 14;
  const rockX = p < 1 ? 0 : Math.cos((life - SPIN) * 1.2 + i) * 6;
  const scale = 0.55 + 0.45 * k;
  // Which face of the card shows: the back (plain pink-white) when turned away.
  const ang = ((turn % 360) + 360) % 360;
  const back = ang > 90 && ang < 270;
  return (
    <div
      style={centred(it.x, it.y + Math.sin(life * 2 + i) * 6, {
        width: w,
        height: h,
        transform: `translate(-50%, -50%) perspective(1000px) rotateY(${turn + rockY}deg) rotateX(${rockX}deg) rotate(${it.tilt}deg) scale(${scale})`,
        filter: speed > 0.05 ? mb(Math.min(34, speed * 16), 0) : undefined,
        opacity: Math.min(1, life * 8),
      })}
    >
      {back ? (
        <div style={{ position: "absolute", inset: 0, borderRadius: w * 0.11, background: "#fff", padding: 7, boxShadow: "0 26px 44px rgba(0,0,0,0.30), 0 6px 12px rgba(0,0,0,0.15)" }}>
          <div style={{ width: "100%", height: "100%", borderRadius: w * 0.09, background: `linear-gradient(160deg, ${tint(0.86)}, #ffffff)` }} />
        </div>
      ) : (
        <ReelFace it={it} w={w} h={h} life={life} />
      )}
    </div>
  );
}

/** The front of a reel card: the clip playing, a profile row, the caption words popping in, a heart. */
function ReelFace({ it, w, h, life }: { it: Extract<StudioEl, { kind: "reels" }>["items"][number]; w: number; h: number; life: number }) {
  return (
      <div style={{ position: "absolute", inset: 0, borderRadius: w * 0.11, background: "#fff", padding: 7, boxShadow: "0 26px 44px rgba(0,0,0,0.30), 0 6px 12px rgba(0,0,0,0.15)" }}>
        {(
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: w * 0.09, overflow: "hidden", background: "#111" }}>
            <Media src={it.src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.02 + life * 0.04})` }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)" }} />
            <div style={{ position: "absolute", left: 12, top: 12, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 30, height: 30, borderRadius: 99, background: `linear-gradient(160deg, ${tint(0.28)}, ${shade(0.1)})`, border: "2.5px solid #fff" }} />
              <div style={{ width: w * 0.32, height: 9, borderRadius: 99, background: "rgba(255,255,255,0.85)" }} />
            </div>
            {it.caption ? (
              <div style={{ position: "absolute", left: 0, right: 0, bottom: h * 0.12, textAlign: "center", fontFamily: "Wide", fontSize: w * 0.17, color: "#fff", textShadow: "0 3px 8px rgba(0,0,0,0.6)", }}>
                {it.caption.split(" ").map((word, j) => {
                  const q = easeOut((life - 0.6 - j * 0.18) / 0.18);
                  return <span key={j} style={{ display: "inline-block", marginRight: 8, opacity: q, transform: `scale(${1.6 - 0.6 * q})`, color: word.startsWith("*") ? `${tint(0.12)}` : "#fff" }}>{word.replace(/^\*/, "")}</span>;
                })}
              </div>
            ) : null}
            <div style={{ position: "absolute", left: 12, right: 12, bottom: 8, height: 5, borderRadius: 9, background: "rgba(255,255,255,0.3)" }}>
              <div style={{ width: `${clamp01(life / 3) * 100}%`, height: "100%", borderRadius: 9, background: "#fff" }} />
            </div>
            {life > 1.1 && life < 2.1 ? (
              <div style={{ position: "absolute", right: 20, bottom: 60 + (life - 1.1) * 160, opacity: 1 - (life - 1.1), transform: `scale(${0.6 + easeOut((life - 1.1) / 0.2) * 0.6})` }}>
                <HeartIcon size={42} />
              </div>
            ) : null}
            <div style={{ position: "absolute", right: 12, bottom: 22, display: "flex", flexDirection: "column", gap: 8 }}>
              {[0, 1, 2].map((d) => <div key={d} style={{ width: 16, height: 16, borderRadius: 99, background: "rgba(255,255,255,0.85)" }} />)}
            </div>
          </div>
        )}
      </div>
  );
}


/** Cards hung on the wall around the speaker (red reel ending): each comes into focus, long soft shadow,
 *  a video plays inside; a "text" card types its lines; a card may swap to a second clip. */
function Wall({ el }: { el: Extract<StudioEl, { kind: "wall" }> }) {
  const { fps } = useVideoConfig();
  return (
    <>
      {el.items.map((it, i) => (
        <Sequence key={i} from={Math.round(it.at * fps)} layout="none">
          <WallCard it={it} i={i} at={it.at} />
        </Sequence>
      ))}
    </>
  );
}

function WallCard({ it, i, at }: { it: Extract<StudioEl, { kind: "wall" }>["items"][number]; i: number; at: number }) {
  const life = useT();
  // Flies in from the camera (the brown-chair reel's end wall): big, soft and see-through first,
  // then small and sharp in its place, turning in from its own side.
  const p = easeOut(life / 0.5);
  const side = it.x < 540 ? 1 : -1;
  const swap = it.swapAt === undefined ? 0 : clamp01((life - (it.swapAt - at)) / 0.3);
  const media = (src: string, o: number) => (
    <div style={{ position: "absolute", inset: 0, opacity: o }}>
      <Media src={src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.04 + life * 0.025})` }} />
    </div>
  );
  return (
    <div
      style={centred(it.x, it.y + Math.sin(life * 1.4 + i) * 4, {
        width: it.w,
        height: it.h,
        borderRadius: 18,
        overflow: "hidden",
        background: it.text ? "#fff" : "#222",
        boxShadow: "26px 34px 34px rgba(0,0,0,0.22), 6px 8px 10px rgba(0,0,0,0.12)",
        transform: `translate(-50%, -50%) perspective(1200px) rotateY(${side * (1 - p) * 28}deg) scale(${1 + (1 - p) * 1.7})`,
        filter: p < 0.98 ? `blur(${(1 - p) * 22}px)` : undefined,
        opacity: Math.min(1, p * 2.5),
      })}
    >
      {it.text ? (
        <WallText lines={it.text} life={life} w={it.w} h={it.h} />
      ) : (
        <>
          {media(it.src!, 1 - swap)}
          {it.swap ? media(it.swap, swap) : null}
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 60%, rgba(0,0,0,0.5) 100%)" }} />
          {it.caption ? (
            <div style={{ position: "absolute", left: 10, right: 10, bottom: 18, textAlign: "center", fontFamily: "PoppinsB", fontSize: it.w * 0.075, color: "#fff", lineHeight: 1.15 }}>
              {it.caption.split(" ").map((word, j) => {
                const q = easeOut((life - 0.4 - j * 0.12) / 0.15);
                return <span key={j} style={{ display: "inline-block", marginRight: 6, opacity: q, transform: `translateY(${(1 - q) * 8}px)`, color: word.startsWith("*") ? "#FFD233" : "#fff" }}>{word.replace(/^\*/, "")}</span>;
              })}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** White card: lines type in big bold blue, a blue blob in the corner, little sparkles. */
function WallText({ lines, life, w, h }: { lines: string[]; life: number; w: number; h: number }) {
  const all = lines.join("\n");
  const shown = Math.floor(clamp01((life - 0.3) / 1.1) * all.length);
  // How many letters each line shows: the letters typed so far, line by line.
  const typed = lines.map((line, j) => {
    const before = lines.slice(0, j).reduce((n, l) => n + l.length + 1, 0);
    return line.slice(0, Math.max(0, shown - before));
  });
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "linear-gradient(170deg, #ffffff, #f1f5ff)" }}>
      <div style={{ position: "absolute", left: -w * 0.18, bottom: -w * 0.18, width: w * 0.55, height: w * 0.55, borderRadius: 999, background: "linear-gradient(160deg, #3B82F6, #1D4ED8)", transform: `scale(${easeOut((life - 0.2) / 0.4)})` }} />
      <svg style={{ position: "absolute", right: w * 0.14, bottom: h * 0.22, opacity: easeOut((life - 0.8) / 0.3) }} width={34} height={34} viewBox="0 0 24 24"><path d="M12 2c.6 5 3 7.4 10 10-7 2.6-9.4 5-10 10-.6-5-3-7.4-10-10 7-2.6 9.4-5 10-10z" fill="#93C5FD" /></svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: h * 0.3, textAlign: "center", fontFamily: "Heavy", color: "#1D4ED8", lineHeight: 1.05 }}>
        {typed.map((part, j) => (
          <div key={j} style={{ fontSize: j === 0 ? w * 0.12 : w * 0.16, minHeight: w * 0.17 }}>{part}</div>
        ))}
      </div>
    </div>
  );
}

/** A framed card's picture: a clip starts when its card comes, a photo stands still. */
const framedMedia = (src: string, style: CSSProperties, from: number) => <Sequence from={Math.round(from * STUDIO_SIZE.fps)} layout="none"><Media src={src} style={style} /></Sequence>;

function Block({ el, side }: { el: StudioEl; side: "back" | "front" }) {
  switch (el.kind) {
    case "label": return el.style === "arc" || el.style === "under" ? <BlackLine el={el} colour={ON_PHOTO ? "#ffffff" : INK} /> : <Label el={el} />;
    case "big": return el.skin === "black" ? <BlackWord el={el} accent={C.red} tempo={TEMPO} /> : <Big el={el} />;
    case "framed": return <Framed el={el} accent={C.red} media={framedMedia} />;
    case "mobile": return <Mobile el={el} accent={C.red} media={framedMedia} />;
    case "full": return <FullScreen el={el} accent={C.red} media={framedMedia} />;
    case "polaroid": return <Polaroids el={el} media={framedMedia} />;
    case "tag": return <Tag el={el} accent={C.red} ink={isDark(C.red) ? "#ffffff" : INK} />;
    case "dotWave": return <DotWave el={el} accent={C.red} />;
    case "floor": return <Floor el={el} accent={C.red} />;
    case "blocks": return <Blocks el={el} accent={C.red} />;
    case "burst": return <Burst el={el} accent={C.red} />;
    case "swing": return <Swing el={el} accent={C.red} />;
    case "chest": return <ChestWords el={el} accent={C.red} />;
    case "sticker": return <Sticker el={el} />;
    case "kinetic": return <Kinetic el={el} />;
    case "loop": return <Loop el={el} />;
    case "swoosh": return <Swoosh el={el} />;
    case "scribble": return <Scribble el={el} />;
    case "marks": return <Marks el={el} />;
    case "card": return <Card el={el} />;
    case "button": return <Button el={el} />;
    case "icon": return <WordIcon el={el} />;
    case "people": return <People el={el} />;
    case "pixels": return <Pixels el={el} />;
    case "ring": return <Ring el={el} />;
    case "alert": return <Alert el={el} />;
    case "follow": return <Follow el={el} />;
    case "pin": return <Pin el={el} />;
    case "calendar": return <Calendar el={el} />;
    case "names": return <Names el={el} />;
    case "glow": return <Glow el={el} />;
    case "photos": return <Photos el={el} />;
    case "collage": return <Collage el={el} />;
    case "stack": return <Stack el={el} />;
    case "retro": return <Retro el={el} />;
    case "pointer": return <PointerMove el={el} />;
    case "drag": return <Drag el={el} />;
    case "helix":
      switch (el.style) {
        case "ribbon": return <HelixRibbon el={el} side={side} />;
        case "saturn": return <HelixSaturn el={el} side={side} />;
        case "lightning": return <HelixLightning el={el} side={side} />;
        case "comet": return <HelixComet el={el} side={side} />;
        default: return <Helix el={el} side={side} />;
      }
    case "pixelRing": return <PixelRing el={el} />;
    case "pixelCorners": return <PixelCorners el={el} />;
    case "disc": return <Disc el={el} />;
    case "reels": return <Reels el={el} side={side} />;
    case "wall": return <Wall el={el} />;
  }
}

/** Drawn in both layers: each half decides what is behind the speaker and what is in front. */
const twoSided = (el: StudioEl) => el.kind === "helix" || (el.kind === "reels" && (el.orbit !== undefined || el.motion !== undefined));

const isBehind = (el: StudioEl) => el.kind === "glow" || el.kind === "disc" || el.kind === "ring" || el.kind === "pixelRing" || ("behind" in el && el.behind === true);

function Layer({ beats, behind }: { beats: StudioBeat[]; behind: boolean }) {
  const t = useT();
  return (
    <AbsoluteFill>
      {beats
        .filter((b) => t >= b.start && t < b.end)
        .flatMap((b, bi) =>
          b.els
            .filter((el) => (twoSided(el) || isBehind(el) === behind) && t >= el.at - 0.001 && (el.until === undefined || t < el.until))
            .map((el, i) => <Block key={`${bi}-${i}-${b.start}`} el={el} side={behind ? "back" : "front"} />),
        )}
    </AbsoluteFill>
  );
}

// ---------------------------------------------------------------------------
// The reel
// ---------------------------------------------------------------------------

/** The words as said, two or three at a time (the word being said in the brand colour). */
function Captions({ words, quiet, until }: { words: StudioReelProps["words"]; quiet: [number, number][]; until: number }) {
  const t = useT();
  if (t >= until || quiet.some(([a, b]) => t >= a && t < b)) return null;
  const i = words.findIndex((w) => t >= w.start_s - 0.05 && t < w.end_s + 0.25);
  if (i < 0) return null;
  const from = i - (i % 3);
  const group = words.slice(from, from + 3);
  return (
    <div style={centred(540, 1640, { display: "flex", gap: 14, background: "rgba(255,255,255,0.94)", padding: "12px 30px", borderRadius: 999, boxShadow: `0 14px 30px rgba(${C.rgb},0.18), 0 2px 0 #fff inset`, whiteSpace: "nowrap" })}>
      {group.map((w, j) => (
        <span key={j} style={{ fontFamily: "PoppinsB", fontSize: 54, color: from + j === i ? C.red : INK }}>{w.text}</span>
      ))}
    </div>
  );
}

/**
 * What stands behind the cut-out speaker (owner, 16 Dec 2026). Colour kinds are drawn here; "blur"
 * and "room" use the speaker's own video (scaled like the speaker so the two line up), "photo" the
 * uploaded picture with a slow push.
 */
function Backdrop({ look, face, t, scale, durationS, x = 0, soft = false }: { look: BackgroundLook; face: StudioReelProps["face"]; t: number; scale: number; durationS: number; /** The speaker's step to the side (the sharp room steps with them). */ x?: number; /** The sharp room's edges melt away. */ soft?: boolean }) {
  const [a, b, c] = look.stops;
  const cover: CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
  const likeSpeaker: CSSProperties = { transform: `${x ? `translateX(${x.toFixed(1)}px) ` : ""}scale(${scale})`, transformOrigin: "50% 100%", ...(soft ? ROOM_FADE : {}) };
  switch (look.kind) {
    case "studio":
      return <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 55% at 50% 35%, ${a} 0%, ${b} 50%, ${c} 100%)` }} />;
    case "solid":
      return <AbsoluteFill style={{ background: b }} />;
    case "gradient":
      return <AbsoluteFill style={{ background: `linear-gradient(180deg, ${a} 0%, ${b} 55%, ${c} 100%)` }} />;
    case "moving": {
      const angle = 160 + 30 * Math.sin(t / 3.2);
      const x = 50 + 24 * Math.sin(t / 2.7);
      const y = 32 + 14 * Math.cos(t / 3.4);
      const glow = mix(a, "#ffffff", 0.4);
      return (
        <AbsoluteFill
          style={{ background: `radial-gradient(circle at ${x}% ${y}%, ${glow}cc 0%, ${glow}00 42%), linear-gradient(${angle}deg, ${a} 0%, ${b} 50%, ${c} 100%)` }}
        />
      );
    }
    case "pattern": {
      const ink = look.lightText ? "rgba(255,255,255,0.16)" : "rgba(17,17,20,0.10)";
      const layer: CSSProperties =
        look.pattern === "dots"
          ? { backgroundImage: `radial-gradient(${ink} 3px, transparent 3.5px)`, backgroundSize: "44px 44px" }
          : look.pattern === "grid"
            ? { backgroundImage: `linear-gradient(${ink} 2px, transparent 2px), linear-gradient(90deg, ${ink} 2px, transparent 2px)`, backgroundSize: "72px 72px" }
            : { backgroundImage: `repeating-linear-gradient(135deg, ${ink} 0 3px, transparent 3px 34px)` };
      return (
        <AbsoluteFill style={{ background: b }}>
          <AbsoluteFill style={layer} />
          <AbsoluteFill style={{ background: `radial-gradient(ellipse 80% 60% at 50% 35%, ${b}00 0%, ${b}00 55%, ${mix(b, "#000000", 0.18)} 100%)` }} />
        </AbsoluteFill>
      );
    }
    case "blur":
    case "room":
      if (!face) return <AbsoluteFill style={{ background: look.base }} />;
      return (
        <AbsoluteFill>
          {/* The room soft and out of focus; it also fills the edges when the speaker is made smaller. */}
          <OffthreadVideo src={staticFile(face.src)} muted style={{ ...cover, filter: "blur(36px) brightness(0.82) saturate(1.1)", transform: "scale(1.2)" }} />
          {look.kind === "room" ? (
            <AbsoluteFill style={likeSpeaker}>
              <OffthreadVideo src={staticFile(face.src)} muted style={cover} />
            </AbsoluteFill>
          ) : null}
        </AbsoluteFill>
      );
    case "photo": {
      const photo = MEDIA.background;
      if (!photo) return <AbsoluteFill style={{ background: look.base }} />;
      const push = 1.03 + 0.05 * clamp01(t / Math.max(1, durationS));
      return (
        <AbsoluteFill>
          <Img src={staticFile(photo.src)} style={{ ...cover, transform: `scale(${push})`, filter: "blur(3px) brightness(0.9)" }} />
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.10) 0%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.25) 100%)" }} />
        </AbsoluteFill>
      );
    }
  }
}

const SIDES = "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.35) 4%, black 13%, black 87%, rgba(0,0,0,0.35) 96%, transparent 100%)";
const SIDE_FADE: CSSProperties = { WebkitMaskImage: SIDES, maskImage: SIDES };
/** The speaker's own sharp room drawn smaller: its four edges melt into the blurred one. */
const ENDS = "linear-gradient(180deg, transparent 0%, black 12%, black 100%)";
const ROOM_FADE: CSSProperties = { WebkitMaskImage: `${SIDES}, ${ENDS}`, maskImage: `${SIDES}, ${ENDS}`, WebkitMaskComposite: "source-in", maskComposite: "intersect" };
/** Black Studio's own background, when the client picked none. */
const BLACK_ROOM: StudioBackground = { kind: "solid", colour: VIDEO_TEMPLATES.black_studio.colours.bg, pattern: "dots", photo: null };

export function StudioReel(props: StudioReelProps) {
  useFonts();
  const t = useT();
  const { fps } = useVideoConfig();
  // One render = one set of props (every frame of a video has the same colour and clips), so the
  // palette and the clip list are set here once for all the blocks instead of passed to each.
  const black = props.variant === "black";
  const accent = props.colour ?? (black ? VIDEO_TEMPLATES.black_studio.colours.accent : STUDIO_ACCENT);
  const look = backgroundLook(props.background ?? (black ? BLACK_ROOM : null), accent);
  // eslint-disable-next-line react-hooks/globals
  C = paletteFor(props.person ? look.accent : accent);
  // eslint-disable-next-line react-hooks/globals
  MEDIA = props.media;
  // Light text on dark backgrounds and on every picture (owner, 16 Dec 2026: text colour by itself).
  // eslint-disable-next-line react-hooks/globals
  ON_PHOTO = !props.person || look.lightText;
  // eslint-disable-next-line react-hooks/globals
  ON_ACCENT = black && !isDark(C.red) ? INK : "#fff";
  // eslint-disable-next-line react-hooks/globals
  TEMPO = props.tempo ?? 1;
  // eslint-disable-next-line react-hooks/globals
  BIG_FONT = FONT_OF[props.fonts ?? "archivo"];
  const frame = useCurrentFrame();
  const camera: CameraLook = props.camera ?? "push";
  const cardAt = props.end_card?.start_s ?? props.duration_s + 1;
  const asIs = t < cardAt && (props.as_is ?? []).some(([a, b]) => t >= a && t < b);

  // Whip pan (the brown-chair reel): the whole frame shoots down (or sideways, every other cut) and
  // smears along the way for 0.18 s either side, a small jump in size with it.
  let smearX = 0;
  let smearY = 0;
  let cutScale = 1;
  let cutX = 0;
  let cutY = 0;
  props.whips.forEach((w, i) => {
    const d = Math.abs(t - w);
    if (d >= 0.18) return;
    const k = Math.pow(1 - d / 0.18, 1.4);
    const side = t < w ? -1 : 1;
    cutScale = Math.max(cutScale, 1 + 0.06 * k);
    if (i % 2 === 0) {
      cutY = side * 260 * k;
      smearY = Math.max(smearY, 48 * k);
    } else {
      cutX = side * 200 * k;
      smearX = Math.max(smearX, 48 * k);
    }
  });
  // White-wash cut: everything goes soft and pale, then comes back.
  let wash = 0;
  let washBlur = 0;
  for (const w of props.washes) {
    const d = Math.abs(t - w);
    if (d < 0.2) {
      const k = 1 - d / 0.2;
      wash = Math.max(wash, k);
      washBlur = Math.max(washBlur, 26 * k);
    }
  }
  // Pushes: a jolt that overshoots a little when a big word lands; a slow, smooth push while talking.
  let zoom = 1;
  for (const z of props.zooms) {
    if (t >= z.start && t < z.end) {
      const p = z.ease === "snap" ? backOut(clamp01((t - z.start) / 0.22)) : smooth(clamp01((t - z.start) / (z.end - z.start)));
      zoom = z.from + (z.to - z.from) * p;
    }
  }
  // The speaker's size glides from the last part's to this part's (a camera pull or push, not a jump).
  const shotAt = props.shots.reduce((k, sh, i) => (t >= sh.start ? i : k), -1);
  const shotNow = props.shots[shotAt]?.scale ?? 1;
  const shotBefore = props.shots[shotAt - 1]?.scale ?? shotNow;
  const shotGlide = shotAt < 0 ? 1 : smooth(clamp01((t - props.shots[shotAt]!.start) / 0.45));
  const stepNow = props.shots[shotAt]?.x ?? 0;
  const stepBefore = props.shots[shotAt - 1]?.x ?? stepNow;
  const shot = { scale: shotBefore + (shotNow - shotBefore) * shotGlide, x: stepBefore + (stepNow - stepBefore) * shotGlide };
  // Camera look "zoomblur": every new part punches in and settles, blurred while it moves.
  const partStarts = props.beats.map((b) => b.start).filter((s) => s > 0.05);
  let punchBlur = 0;
  if (camera === "zoomblur") {
    for (const s of partStarts) {
      const d = t - s;
      if (d >= 0 && d < 0.34) {
        const k = 1 - smooth(d / 0.34);
        cutScale = Math.max(cutScale, 1 + 0.13 * k);
        punchBlur = Math.max(punchBlur, 7 * k);
      }
    }
  }
  // Black Studio's cuts: the whole picture goes soft for a blink on either side.
  for (const at of props.blurs ?? []) {
    const d = Math.abs(t - at);
    if (d < 0.17) punchBlur = Math.max(punchBlur, 15 * Math.pow(1 - d / 0.17, 1.3));
  }
  // Camera look "focus": the room is sharp at each cut and goes soft while the speaker talks (rack focus).
  let roomBlur = 0;
  if (camera === "focus") {
    const last = partStarts.filter((s) => s <= t).at(-1) ?? 0;
    roomBlur = 7 * smooth((t - last - 0.25) / 0.9);
  }
  // Camera look "drift": the room slides apart from the speaker, slowly (depth).
  const drift = camera === "drift" ? { x: Math.sin(t * 0.32) * 34, y: Math.cos(t * 0.27) * 20, s: 1.07 } : { x: 0, y: 0, s: 1 };
  const glitch = glitchAt(props.cuts, t, frame);
  // The camera never stands quite still: a slow float (a little more in the drift look).
  const floatX = Math.sin(t * 0.7) * (camera === "drift" ? 9 : 5) + glitch.x;
  const floatY = Math.cos(t * 0.55) * (camera === "drift" ? 7 : 4);
  // The words and cards in front move less than the speaker (depth).
  const frontZoom = 1 + (zoom - 1) * 0.35;
  const cutFilter =
    [smearX > 1.5 ? mb(smearX, 0) : smearY > 1.5 ? mb(0, smearY) : undefined, washBlur > 0.5 ? `blur(${washBlur}px)` : punchBlur > 0.5 ? `blur(${punchBlur.toFixed(1)}px)` : undefined, glitch.filter]
      .filter(Boolean)
      .join(" ") || undefined;
  const plainBackdrop = look.kind === "studio" || look.kind === "solid" || look.kind === "gradient" || look.kind === "moving";
  // A preview layer draws only its own part (see StudioReelProps.preview).
  const only = props.preview;
  const room = !only || only === "plate";
  const wordsOn = only !== "person";
  const speakerOn = only !== "word";

  return (
    <AbsoluteFill style={{ background: !room ? "transparent" : props.person ? look.base : "#e6e6ea", overflow: "hidden" }}>
      <MotionBlurDefs />
      <AbsoluteFill style={{ transform: `translate(${cutX}px, ${cutY}px) scale(${cutScale})`, transformOrigin: "50% 40%", filter: cutFilter }}>
        <AbsoluteFill style={{ transform: `translate(${floatX}px, ${floatY}px) scale(${zoom})`, transformOrigin: "50% 40%" }}>
          {props.person ? (
            <>
              {room ? (
                <AbsoluteFill style={{ transform: `translate(${drift.x}px, ${drift.y}px) scale(${drift.s})`, filter: roomBlur > 0.4 ? `blur(${roomBlur.toFixed(1)}px)` : undefined }}>
                  <Backdrop look={look} face={props.face} t={t} scale={shot.scale} durationS={props.duration_s} x={shot.x} soft={black} />
                  {plainBackdrop && props.texture && props.texture !== "clean" ? <Texture kind={props.texture} t={t} light={look.lightText} /> : null}
                  {black && plainBackdrop && look.lightText ? <BlackLight accent={C.red} t={t} /> : null}
                </AbsoluteFill>
              ) : null}
              {wordsOn ? <Layer beats={props.beats} behind /> : null}
              {speakerOn ? (
                <AbsoluteFill
                  style={{
                    transform: `${shot.x ? `translateX(${shot.x.toFixed(1)}px) ` : ""}scale(${shot.scale})`,
                    transformOrigin: "50% 100%",
                    // On black a thin light runs round the speaker, so dark hair and clothes do not vanish.
                    filter: black && look.lightText ? `drop-shadow(0 0 1.5px rgba(255,255,255,0.45)) drop-shadow(0 0 22px rgba(${C.rgb},0.30))` : "drop-shadow(0 26px 30px rgba(0,0,0,0.20))",
                  }}
                >
                  {/* A close speaker is cut by the clip's own sides; drawn smaller, those straight edges melt into the black. */}
                  <OffthreadVideo src={staticFile(props.person.src)} transparent muted style={{ width: "100%", height: "100%", ...(props.drop ? { transform: `translateY(${props.drop}px)` } : {}), ...(black ? SIDE_FADE : {}) }} />
                </AbsoluteFill>
              ) : null}
              {/* Soft floor: hides the hard bottom edge of the table under the speaker (colour backgrounds only). It goes on below the frame, so the camera float never lifts it off the edge. */}
              {look.floor && room ? <div style={{ position: "absolute", left: -40, right: -40, top: 0, height: 2000, background: `linear-gradient(180deg, ${look.floor}00 1690px, ${look.floor} 1862px)` }} /> : null}
            </>
          ) : props.face && room ? (
            // No cut-out: the speaker's own video fills the frame (never made smaller: the edges would show).
            <AbsoluteFill style={{ transform: `scale(${Math.max(1, shot.scale)})`, transformOrigin: "50% 40%" }}>
              <OffthreadVideo src={staticFile(props.face.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </AbsoluteFill>
          ) : null}
          {props.person || !wordsOn ? null : <Layer beats={props.beats} behind />}
        </AbsoluteFill>
        {props.face && asIs && room ? (
          // No speaker here: the upload as it is (a touch larger, so a whip never shows an edge).
          <AbsoluteFill style={{ transform: "scale(1.02)" }}>
            <OffthreadVideo src={staticFile(props.face.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </AbsoluteFill>
        ) : null}
        <AbsoluteFill style={{ transform: `translate(${floatX * 0.4}px, ${floatY * 0.4}px) scale(${frontZoom})`, transformOrigin: "50% 40%" }}>
          {wordsOn ? <Layer beats={props.beats} behind={false} /> : null}
        </AbsoluteFill>
        {black && room && !asIs ? <Sparkles t={t} colour={look.lightText ? "#ffffff" : C.red} /> : null}
        {only ? null : black ? <BlackCaptions words={props.words} quiet={props.quiet} until={cardAt} accent={C.red} /> : <Captions words={props.words} quiet={props.quiet} until={cardAt} />}
      </AbsoluteFill>
      {wash > 0 && !only ? <AbsoluteFill style={{ background: "#f7f7f9", opacity: wash * 0.75 }} /> : null}
      {props.cuts && props.cuts.length > 0 && t < cardAt && !only ? black ? <BlackCuts cuts={props.cuts} accent={C.red} /> : <CutFx cuts={props.cuts} /> : null}
      {props.end_card && !only ? (
        <Sequence from={Math.round(props.end_card.start_s * fps)}>
          <StudioEndCard
            face={props.face}
            stillS={props.end_card.still_s}
            {...(props.face_place ? { place: props.face_place } : {})}
            name={props.name}
            role={props.role}
            look={look}
            // Simple (owner, 19 Dec 2026: "end card bhi simple ho, B-roll wala nahi"): no pictures going round.
            pictures={[]}
          />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
}

// --- Studio Pop's own end card ----------------------------------------------------------------------

/**
 * The closing card in Studio Pop's own look (owner, 18 Dec 2026: "end card bhi template se related"):
 * the studio's light background with a glow in the brand colour and its marks, the speaker's still
 * picture in a circle whose brand-colour ring draws itself, the video's own pictures as cards that go
 * once round the circle like the clock circle (C5) and stay there floating, the name landing like the
 * big words with a hand-drawn underline, the role on a white pill, and the follow bar the 3D mouse
 * clicks. Times in STUDIO_END (lib/studio-blocks.ts), shared with the sounds. Something always moves.
 */
const END_CX = 540;
const END_CY = 700;
const END_R = 220;
function StudioEndCard({ face, stillS, place, name, role, pictures, look }: { face: StudioReelProps["face"]; stillS: number; place?: FacePlacement; name: string; role: string; pictures: string[]; look: BackgroundLook }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const since = (at: number) => t - at;
  const pop = spring({ frame: frame - Math.round(STUDIO_END.circle * fps), fps, config: { damping: 12, stiffness: 170 } });
  const head = headTransform({ x: END_R, y: END_R + 45, scale: 0.7 }, place, { x0: 0, y0: 0, x1: 2 * END_R, y1: 2 * END_R });
  const ringR = END_R + 22;
  const ringLen = 2 * Math.PI * ringR;
  const draw = easeOut(clamp01(since(STUDIO_END.circle + 0.1) / 0.55));
  // The cards: once round the circle (the clock circle), then they stay on it and float.
  const ring = { cx: END_CX, cy: END_CY, rx: 390, ry: 260 };
  const circle = { r: 390, rUp: 300, rDown: 330 };
  const angles = (pictures.length >= 4 ? [-150, -30, 150, 30] : pictures.length === 3 ? [-150, -30, 90] : pictures.length === 2 ? [180, 0] : [0]).map((d) => (d * Math.PI) / 180);
  const letters = [...name];
  const nameSize = Math.min(118, Math.floor(940 / Math.max(1, letters.length * 0.72)));
  const nameY = END_CY + END_R + 150;
  const under = easeOut(clamp01(since(STUDIO_END.name + 0.25) / 0.4));
  const roleS = spring({ frame: frame - Math.round(STUDIO_END.role * fps), fps, config: { damping: 13, stiffness: 190 } });
  const barS = spring({ frame: frame - Math.round(STUDIO_END.bar * fps), fps, config: { damping: 16, stiffness: 190 } });
  const barY = 1560;
  const text = "Follow for more";
  const shown = Math.round(text.length * clamp01(since(STUDIO_END.bar + 0.1) / 0.45));
  const clicked = t >= STUDIO_END.click;
  const press = clicked && t < STUDIO_END.click + 0.12 ? 0.82 : 1;
  const bubble = spring({ frame: frame - Math.round((STUDIO_END.click + 0.1) * fps), fps, config: { damping: 14, stiffness: 230 } });
  // The 3D mouse: in from the lower right on a curve, onto the bar's button, presses it.
  const mouseFrom = STUDIO_END.click - 0.55;
  const mouse = (u: number) => {
    const k = easeOut(clamp01(u));
    return { x: 1160 - (1160 - 900) * k - 120 * Math.sin(Math.PI * k), y: 1880 - (1880 - (barY - 10)) * k };
  };
  const mNow = mouse((t - mouseFrom) / 0.5);
  const mBefore = mouse((t - 1 / fps - mouseFrom) / 0.5);
  // The same background as the video (owner, 19 Dec 2026: "bg colour change karein to end card ka
  // colour bhi change ho"). "Your room" would show the speaker talking behind the card, so it is
  // the blurred room here. Text turns white on dark backgrounds, as in the video.
  const light = look.lightText;
  const endLook: BackgroundLook = look.kind === "room" ? { ...look, kind: "blur" } : look;
  return (
    <AbsoluteFill style={{ background: look.base, overflow: "hidden" }}>
      <Backdrop look={endLook} face={face} t={t} scale={1} durationS={4} />
      <AbsoluteFill style={{ background: `radial-gradient(circle at ${END_CX}px ${END_CY}px, rgba(${C.rgb},${0.2 * Math.min(1, pop)}) 0px, rgba(${C.softRgb},0.08) 420px, transparent 760px)` }} />
      <Texture kind="dots" t={t} light={light} />
      {/* The studio's marks, popping in round the edges. */}
      {([[120, 220, "+"], [960, 300, "×"], [140, 1260, "○"], [950, 1180, "□"], [520, 120, "+"]] as const).map(([x, y, ch], i) => {
        const m = spring({ frame: frame - 4 - i * 3, fps, config: { damping: 11, stiffness: 200 } });
        return (
          <div key={i} style={centred(x, y + Math.sin(t * 2 + i) * 6, { transform: `translate(-50%, -50%) scale(${m}) rotate(${t * 20 * (i % 2 ? 1 : -1)}deg)` })}>
            <MarkShape ch={ch} red={i % 2 === 0} light={light} />
          </div>
        );
      })}
      {/* Pixel squares in two corners, in the brand colour. */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const q = spring({ frame: frame - 6 - i * 2, fps, config: { damping: 14, stiffness: 200 } });
        const corner = i < 3 ? { x: 70 + i * 46, y: 60 + (i % 2) * 46 } : { x: 1010 - (i - 3) * 46, y: 1860 - ((i - 3) % 2) * 46 };
        return <div key={`p${i}`} style={{ position: "absolute", left: corner.x - 18, top: corner.y - 18, width: 36, height: 36, background: i % 2 ? C.red : tint(0.45), transform: `scale(${q})` }} />;
      })}
      {/* The speaker's still picture in a circle, white rim, and the brand ring drawing itself. */}
      <div style={{ position: "absolute", left: END_CX - END_R, top: END_CY - END_R, width: 2 * END_R, height: 2 * END_R, transform: `scale(${Math.max(0, pop)})` }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden", background: "#d9d9de", border: "12px solid #fff", boxShadow: `0 26px 60px rgba(${C.deepRgb},0.28)` }}>
          <div style={{ position: "absolute", left: head.left - 12, top: head.top - 12, width: 1080, height: 1920, transform: `scale(${head.scale})`, transformOrigin: "0 0" }}>
            <StillFace face={face} stillS={stillS} />
          </div>
        </div>
      </div>
      <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <circle cx={END_CX} cy={END_CY} r={ringR} fill="none" stroke={C.red} strokeWidth={9} strokeLinecap="round" strokeDasharray={ringLen} strokeDashoffset={ringLen * (1 - draw)} transform={`rotate(${-90 + t * 30} ${END_CX} ${END_CY})`} />
        <circle cx={END_CX + ringR * Math.cos(((t * 30 - 90 + 360 * draw) * Math.PI) / 180)} cy={END_CY + ringR * Math.sin(((t * 30 - 90 + 360 * draw) * Math.PI) / 180)} r={draw > 0 && draw < 1 ? 13 : 0} fill={C.red} />
      </svg>
      {/* The video's pictures: once round the circle, then they stay on it, floating. */}
      {pictures.map((src, i) => {
        const life = since(STUDIO_END.cards + i * 0.06);
        if (life < 0) return null;
        const p = clamp01(life / STUDIO_END.round);
        const k = 0.5 - 0.5 * Math.cos(Math.PI * p);
        const th = angles[i % angles.length]! - (1 - k) * Math.PI * 2;
        const at = onClock(ring, circle, th);
        const bob = p >= 1 ? Math.sin(t * 2.2 + i * 1.7) * 7 : 0;
        const tilt = (i % 2 ? 6 : -6) * k + (p >= 1 ? Math.sin(t * 1.4 + i) * 2 : 0);
        return (
          <div key={`c${i}`} style={centred(at.x, at.y + bob, { width: 190, height: 290, borderRadius: 24, overflow: "hidden", background: "#fff", border: "8px solid #fff", boxShadow: `0 18px 36px rgba(${C.deepRgb},0.25)`, transform: `translate(-50%, -50%) rotate(${tilt}deg) scale(${0.6 + 0.4 * k})`, opacity: Math.min(1, life * 8) })}>
            <Media src={src} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 16 }} />
          </div>
        );
      })}
      {/* The name, landing letter by letter like the big words, with a hand-drawn underline. */}
      <div style={{ position: "absolute", left: 0, width: 1080, top: nameY - nameSize * 0.62, textAlign: "center", whiteSpace: "nowrap" }}>
        {letters.map((ch, i) => {
          const q = easeOut(clamp01((since(STUDIO_END.name) - i * 0.03) / 0.22));
          return (
            <span key={i} style={{ display: "inline-block", fontFamily: BIG_FONT, fontSize: nameSize, color: light ? "#fff" : INK, opacity: q, transform: `translateY(${(1 - q) * 50}px) scale(${1.4 - 0.4 * q})`, filter: q < 0.97 ? mb(0, (1 - q) * 24) : undefined, textShadow: light ? "0 6px 22px rgba(0,0,0,0.45)" : "4px 5px 0 #d6d6dd" }}>
              {ch === " " ? "\u00a0" : ch}
            </span>
          );
        })}
      </div>
      <svg width={1080} height={80} style={{ position: "absolute", left: 0, top: nameY + nameSize * 0.42 }}>
        <path d="M250 40 C 420 10, 660 70, 830 30" fill="none" stroke={C.red} strokeWidth={12} strokeLinecap="round" strokeDasharray={640} strokeDashoffset={640 * (1 - under)} />
      </svg>
      {role ? (
        <div style={centred(540, nameY + nameSize * 0.42 + 120, { transform: `translate(-50%, -50%) scale(${roleS}) rotate(-2deg)`, background: "#fff", color: INK, fontFamily: "PoppinsSB", fontSize: 44, padding: "14px 40px", borderRadius: 999, boxShadow: "0 14px 28px rgba(0,0,0,0.14)", whiteSpace: "nowrap" })}>
          {role}
        </div>
      ) : null}
      {/* The follow bar, typed, then the mouse clicks its button. */}
      {clicked ? <Bubble text="Following!" s={bubble} x={420} y={barY - 140} /> : null}
      <div style={centred(540, barY, { transform: `translate(-50%, -50%) translateY(${(1 - barS) * 90}px)`, opacity: Math.min(1, Math.max(0, barS) * 1.4) })}>
        <Bar
          width={900}
          text={<>{text.slice(0, shown)}<span style={{ color: C.red, opacity: !clicked && Math.floor(t * 3) % 2 === 0 ? 1 : 0 }}>|</span></>}
          button={clicked ? <IconSvg name="check" size={46} stroke={3.4} color={ON_ACCENT} /> : <SendIcon />}
          pressed={press}
        />
      </div>
      {t >= mouseFrom ? <MouseAt x={mNow.x} y={mNow.y} vx={(mNow.x - mBefore.x) * fps} vy={(mNow.y - mBefore.y) * fps} pressed={press < 1} opacity={1} /> : null}
    </AbsoluteFill>
  );
}
