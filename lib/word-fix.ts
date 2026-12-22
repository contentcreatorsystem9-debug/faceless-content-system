// QA box "Words on screen" (owner, 18 Dec 2026): the team fixes a Studio Pop part's big word by hand,
// without AI or HeyGen (applied by applyWordFix in lib/studio-layout.ts). Small and pure, so the
// admin page can use it too.

/** auto = where the system put it; behind / in front of the speaker; above the head; on the chest. */
export const WORD_PLACES = ["auto", "behind", "front", "above", "chest"] as const;
export type WordPlace = (typeof WORD_PLACES)[number];
/** size: times bigger or smaller; dx / dy: pixels moved (1080 x 1920 frame); hide: not drawn. */
/** Where the system itself put a part's big word (saved for the QA box, never "auto"). */
export type PlacedWord = { part: number; place: Exclude<WordPlace, "auto"> };
export type WordFix = { part: number; place: WordPlace; size: number; dx: number; dy: number; hide: boolean };
export const WORD_FIX_LIMITS = { size_min: 0.5, size_max: 1.8, size_step: 0.1, move_max: 900, move_step: 40 } as const;
export const WORD_PLACE_LABELS: Record<WordPlace, string> = {
  auto: "Keep the system's choice",
  behind: "Behind the person",
  front: "In front of the person",
  above: "Above the head",
  chest: "On the chest",
};

/** A box in the 1080 x 1920 frame. */
export type FrameBox = { x0: number; x1: number; y0: number; y1: number };
/** A big word as the system placed it (big = the plain big word; retro / stack = typed or stacked words). */
export type WordSpot = { kind: "big" | "retro" | "stack"; x: number; y: number; size: number; behind: boolean; /** Black Studio: "behind the person" also brings it down behind the head. */ drops?: boolean };

/** Where a word above the head goes when the team puts it behind the person: its lower part behind the hair. */
export const behindTheHead = (y: number, size: number, head: { y0: number }): number => Math.round(Math.max(y, head.y0 - 0.16 * size));

const WORD_GAP = 14;
const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Where a big word lands after a hand fix: the one rule shared by the video (applyWordFix in
 * lib/studio-layout.ts) and the QA box's live preview, so the preview shows what the video will.
 * `head` is the speaker's head box in that part.
 */
export function fixedWord(word: WordSpot, fix: Pick<WordFix, "place" | "size" | "dx" | "dy">, head: FrameBox): WordSpot {
  const size = Math.round(word.size * clampTo(fix.size, WORD_FIX_LIMITS.size_min, WORD_FIX_LIMITS.size_max));
  const half = size * 0.475;
  let { y, behind } = word;
  if (fix.place === "behind" && word.kind === "big") {
    if (word.drops && !behind) y = behindTheHead(y, word.size, head);
    behind = true;
  }
  else if (fix.place === "front" && word.kind === "big") behind = false;
  else if (fix.place === "above") {
    if (word.kind === "big") behind = false;
    y = Math.round(Math.max(110 + half, head.y0 - WORD_GAP - half));
  } else if (fix.place === "chest") {
    if (word.kind === "big") behind = false;
    y = Math.round(Math.min(1880 - half, head.y1 + WORD_GAP + half));
  }
  y = Math.round(clampTo(y + fix.dy, half, 1920 - half));
  const x = fix.dx !== 0 ? Math.round(clampTo(word.x + fix.dx, 0, 1080)) : word.x;
  return { kind: word.kind, x, y, size, behind };
}
