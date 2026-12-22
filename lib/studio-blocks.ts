// Studio Pop (owner, 16 Dec 2026): the blocks the studio director may choose, one per part of the
// video. Pure constants, shared by the Claude schema (lib/ai-schemas.ts), the rules
// (lib/studio-director.ts) and the layout (lib/studio-layout.ts).

/**
 * The main block of a part. What each one puts on screen (prompts/studio-director.md says the same):
 * - big_word: one huge glossy word behind the head, a thin line above it, a sticker and a small card.
 * - kinetic: the words fly in one by one, then a retro word (Bungee) with a mouse.
 * - reels: 2 to 4 reel cards spin in around the speaker, a search bar types the line. Needs 2+ clips.
 * - wall: 3 or 4 cards hang on the wall around the head (one of them a typing text card). Needs 2+ clips.
 * - phone: two tilted phones on a grid, one with a scrolling feed, words stacked under them. Needs 2+ clips.
 * - photos: one or two photos fly in beside the speaker, a big word behind the head. Needs 1+ clip.
 * - number: a big number behind the head in a pixel ring. Only when a number is said.
 * - cards: two app-like cards (an icon, a chart, a document) beside the speaker, a big word.
 * - search_bar: a big word on top, a search bar types the line, a pointer clicks.
 * - follow: the follow bar is typed and clicked (the closing ask). Only in the last part.
 */
export const STUDIO_BLOCKS = ["big_word", "kinetic", "reels", "wall", "phone", "photos", "number", "cards", "search_bar", "follow"] as const;
export type StudioBlock = (typeof STUDIO_BLOCKS)[number];

/** How many clips (or photos) a block needs at least. */
export const STUDIO_MEDIA_NEEDED: Record<StudioBlock, number> = {
  big_word: 0,
  kinetic: 0,
  reels: 2,
  wall: 2,
  phone: 2,
  photos: 1,
  number: 0,
  cards: 0,
  search_bar: 0,
  follow: 0,
};

/** The small app card a part may show (icons drawn in remotion/studio/StudioReel.tsx). */
export const STUDIO_CARDS = ["none", "chart", "doc", "menu", "house", "bed", "wallet", "hotel", "pin", "user", "calendar", "heart"] as const;
export type StudioCard = (typeof STUDIO_CARDS)[number];

/** At most this many clips per part (the main pick + the other pictures that fitted). */
export const STUDIO_MAX_MEDIA = 4;

/** After the mouse clicks an app card, its word is typed under it one letter every this many seconds. */
export const CARD_TYPE_STEP_S = 0.07;

/**
 * The clock circle (owner's "C5", 18 Dec 2026): 3–4 reel cards go once round the head and STAY on the
 * circle round it (owner: "gol ghoom kar wahi pe ruk jayein"), two above and two below, then float.
 * Shared by the layout (where they stop) and the drawing (the path), so both use the same circle.
 */
export const CLOCK_CARD_SCALE = 0.8;
/** How far a card's middle keeps from the top and the bottom of the frame (half a card + a margin). */
export const CLOCK_EDGE = 230;
/** Where the cards stop on the circle, in degrees (0 = right of the head, 90 = below it). */
export const CLOCK_ANGLES: Record<2 | 4, number[]> = { 4: [-150, -30, 150, 30], 2: [180, 0] };

/** How far a stopped card's inner edge keeps from the side of the head (owner, 19 Dec 2026: "head ke thore paas"). */
export const CLOCK_GAP = 30;
const CLOCK_HALF_CARD = (250 * CLOCK_CARD_SCALE) / 2;

/**
 * The circle round the head: one width, and an up / down reach that keeps every card in the frame.
 * With the head's half width (`hw`) the width is just enough for a stopped card to sit CLOSE beside
 * the head (CLOCK_GAP); the up / down reach stays wide, so on its way round a card passes above the
 * hair and under the chin, never over the face. Without `hw` (an older layout) the old round circle.
 */
export function clockCircle(ring: { cx: number; cy: number; rx: number; ry: number; hw?: number }): { r: number; rUp: number; rDown: number } {
  const wide = Math.max(ring.rx, ring.ry + 120);
  const r = ring.hw ? Math.min(wide, Math.round((ring.hw + CLOCK_GAP + CLOCK_HALF_CARD) / Math.cos(Math.PI / 6))) : wide;
  return { r, rUp: Math.max(60, Math.min(wide, ring.cy - CLOCK_EDGE)), rDown: Math.max(60, Math.min(wide, 1920 - CLOCK_EDGE - ring.cy)) };
}

/** A point of the circle at angle `th` (radians). */
export function onClock(ring: { cx: number; cy: number }, c: { r: number; rUp: number; rDown: number }, th: number): { x: number; y: number } {
  const sin = Math.sin(th);
  return { x: ring.cx + c.r * Math.cos(th), y: ring.cy + (sin < 0 ? c.rUp : c.rDown) * sin };
}

/**
 * Studio Pop's own end card (owner, 18 Dec 2026: "end card bhi template se related"): seconds after the
 * card starts when each thing happens, shared by the drawing (remotion/studio/StudioReel.tsx) and the
 * sounds (lib/studio-sounds.ts studioEndCardCues).
 */
export const STUDIO_END = { circle: 0.08, cards: 0.22, round: 1.0, name: 0.4, role: 0.62, bar: 0.7, click: 1.42 } as const;

/** The video's own pictures for the end card's cards: real clips of the reel cards, the wall and the photos, up to 4, no repeats. */
export function studioEndPictures(beats: { els: { kind: string; items?: unknown[] }[] }[]): string[] {
  const out: string[] = [];
  for (const b of beats)
    for (const el of b.els) {
      if (el.kind !== "reels" && el.kind !== "wall" && el.kind !== "photos") continue;
      for (const it of el.items ?? []) {
        const src = (it as { src?: unknown }).src;
        if (typeof src === "string" && !src.startsWith("design:") && !out.includes(src)) out.push(src);
      }
    }
  return out.slice(0, 4);
}

/**
 * The caption page at a moment: up to three words said together. A word already written big (said in a
 * quiet stretch) is never repeated, and a page never crosses such a stretch. Pure.
 */
export function captionPage<W extends { start_s: number; end_s: number }>(words: W[], quiet: [number, number][], t: number): { words: W[]; now: number } | null {
  const written = (w: W) => quiet.some(([a, b]) => w.start_s >= a && w.start_s < b);
  let i = -1;
  words.forEach((w, k) => {
    if (t >= w.start_s - 0.05) i = k;
  });
  const word = words[i];
  if (!word || written(word) || t >= word.end_s + 0.25) return null;
  let run = i;
  while (run > 0 && !written(words[run - 1]!)) run--;
  const from = i - ((i - run) % 3);
  const page: W[] = [];
  for (const w of words.slice(from, from + 3)) {
    if (written(w)) break;
    page.push(w);
  }
  return { words: page, now: i - from };
}
