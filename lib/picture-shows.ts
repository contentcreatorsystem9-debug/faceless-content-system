import type { StudioEl } from "@/remotion/studio/StudioReel";

// Three ways of showing a part's pictures, on both studio templates (owner, 23 Dec 2026: "ye teeno
// add karo"):
//   mobile   = the clip plays inside a phone standing beside the speaker
//   full     = the clip fills the whole screen for 1 to 2 seconds, then the speaker is back
//   polaroid = one or two photos with a white edge fall in tilted, a word of the line written under each
// Every place comes from the measured head of the part, so it holds for any speaker. The phone and the
// photos never cover the face; the full screen covers it on purpose, for a moment. Pure.

export const PICTURE_STYLES = ["mobile", "full", "polaroid"] as const;
export type PictureStyle = (typeof PICTURE_STYLES)[number];
export const isPictureStyle = (show: string | undefined): show is PictureStyle => PICTURE_STYLES.includes(show as PictureStyle);

type Box = { x0: number; x1: number; y0: number; y1: number };
type Card = { x: number; y: number; w: number; h: number };

const W = 1080;
/** The captions are written under this line. */
const FLOOR = 1560;
/** Room kept free at the frame's side (px). */
const EDGE = 40;
const GAP = 16;
const MOBILE = { w: 350, h: 720 } as const;
const POLAROID = { w: 350, h: 430 } as const;
/** The full screen clip: this share of the part, never shorter or longer than this (s). */
export const FULL_SCREEN = { share: 0.45, min_s: 1, max_s: 2 } as const;

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * A card on one side of the speaker, standing on the captions: under the chin when it fits there,
 * else beside the head, smaller when the room is narrow. Whole in the frame and never on the face.
 */
export function besideSpot(head: Box, side: -1 | 1, size: { w: number; h: number }): Card {
  const place = (k: number, x?: number): Card => {
    const w = size.w * k;
    const h = size.h * k;
    return { x: round(x ?? (side < 0 ? EDGE + w / 2 : W - EDGE - w / 2)), y: round(FLOOR - h / 2), w: round(w), h: round(h) };
  };
  const whole = place(1);
  const inner = side < 0 ? whole.x + whole.w / 2 : whole.x - whole.w / 2;
  const clear = side < 0 ? inner <= head.x0 - GAP : inner >= head.x1 + GAP;
  if (clear || FLOOR - size.h >= head.y1 + GAP) return whole;
  // Smaller: either it ends under the chin, or it fits in the room beside the head.
  const under = (FLOOR - head.y1 - GAP) / size.h;
  const room = (side < 0 ? head.x0 : W - head.x1) - GAP - EDGE;
  return place(clamp(Math.max(under, room / size.w), 0.35, 1));
}

/**
 * When the full screen clip shows: after the big word has been read when there is time, else before it
 * is said, else in the middle of the part. The part always opens and closes on the speaker.
 */
export function fullWindow(s: number, e: number, bigAt?: number): { from: number; to: number; coversWord: boolean } {
  const dur = e - s;
  const lead = Math.min(0.35, dur * 0.2);
  const tail = Math.min(0.45, dur * 0.25);
  const len = Math.min(clamp(dur * FULL_SCREEN.share, FULL_SCREEN.min_s, FULL_SCREEN.max_s), dur - lead - tail);
  const out = (from: number, coversWord: boolean) => ({ from: round(from), to: round(from + len), coversWord });
  if (bigAt === undefined) return out(s + lead + (dur - lead - tail - len) * 0.4, false);
  if (bigAt + 0.8 + len <= e - tail) return out(Math.max(s + lead, bigAt + 0.8), false);
  if (s + lead + len <= bigAt - 0.1) return out(s + lead, false);
  return out(s + lead + (dur - lead - tail - len) / 2, true);
}

/**
 * Two photos stand one on each side of the speaker when both are large there; with a close head they
 * hang one over the other on the side with room instead of both getting small.
 */
export function polaroidSpots(head: Box, side: -1 | 1, count: number): (Card & { tilt: number })[] {
  const own = besideSpot(head, side, POLAROID);
  if (count < 2) return [{ ...own, tilt: side * 6 }];
  const other = besideSpot(head, -side as -1 | 1, POLAROID);
  if (Math.min(own.w, other.w) < POLAROID.w * 0.9 && own.w > other.w * 1.1) {
    return [{ ...own, y: round(own.y - own.h * 0.98), tilt: side * 5 }, { ...own, tilt: side * -4 }];
  }
  // The second stands a little higher when there is room, so the two do not look like a row.
  const lift = clamp(other.y - other.h / 2 - (head.y1 + GAP), 0, 90);
  return [{ ...own, tilt: side * 6 }, { ...other, y: round(other.y - lift), tilt: side * -6 }];
}

/** Blown up more than this to fill 1080 x 1920, a clip looks soft. */
const MAX_BLOW_UP = 1.8;
/** Big enough for the whole screen? A landscape HD-ready clip (1280 x 720) is not, a Full HD one is. */
export function fillsScreen(card: { width: number; height: number } | undefined): boolean {
  return !!card && card.width > 0 && card.height > 0 && Math.max(W / card.width, 1920 / card.height) <= MAX_BLOW_UP;
}
/** The part's pictures with the ones sharp enough for the whole screen first. */
export const crispFirst = (media: string[], crisp?: string[]): string[] => [...media].sort((a, b) => Number(!!crisp?.includes(b)) - Number(!!crisp?.includes(a)));

/** The words said while the clip is full screen are always in the captions: nothing is quiet then. */
export function speakDuring(quiet: [number, number][], from: number, to: number): [number, number][] {
  return quiet.flatMap(([a, b]): [number, number][] => {
    if (b <= from || a >= to) return [[a, b]];
    return [...(a < from ? [[a, from] as [number, number]] : []), ...(b > to ? [[to, b] as [number, number]] : [])];
  });
}

/** The pieces that show a part's pictures in this way. `side` = where a single one stands. */
export function pictureShow(
  style: PictureStyle,
  part: { media: string[]; tags: string[] },
  ctx: { s: number; e: number; head: Box; side: -1 | 1; bigAt?: number },
): StudioEl[] {
  const { s, e, head, side } = ctx;
  const dur = e - s;
  if (part.media.length === 0) return [];
  const at = (offset: number) => round(clamp(s + offset, s, e - 0.3));
  if (style === "full") {
    const { from, to } = fullWindow(s, e, ctx.bigAt);
    return [{ kind: "full", at: from, until: to, out: to, src: part.media[0]! }];
  }
  if (style === "mobile") return [{ kind: "mobile", at: at(Math.min(0.2, dur * 0.1)), src: part.media[0]!, side, ...besideSpot(head, side, MOBILE) }];
  // Two photos only when the part has the time for both to land and be seen.
  const count = part.media.length >= 2 && dur >= 1.8 ? 2 : 1;
  const spots = polaroidSpots(head, side, count);
  const items = part.media.slice(0, count).map((src, i) => {
    return { ...spots[i]!, src, at: at(i === 0 ? Math.min(0.2, dur * 0.1) : Math.min(0.9, dur * 0.4)), text: (part.tags[i] ?? "").toLowerCase() };
  });
  return [{ kind: "polaroid", at: items[0]!.at, items }];
}
