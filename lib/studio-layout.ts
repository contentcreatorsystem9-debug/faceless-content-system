import type { TimedWord } from "@/lib/broll";
import { normalizeToken } from "@/lib/captions";
import type { StudioChoice } from "@/lib/studio-director";
import { FACE_REF, type FaceFit } from "@/lib/templates";
import type { StudioBeat, StudioEl, StudioReelProps } from "@/remotion/studio/StudioReel";

// Studio Pop layout (owner, 16 Dec 2026). Pure: the director's choice for each part (lib/studio-
// director.ts) → the timed blocks StudioReel draws, in pixels. The recipes are the approved sample
// (remotion/reference-sample/render.mjs, v6), anchored to the speaker's head: the measured face
// (lib/face-find.ts) is scaled with the shot, so a big word sits just behind the head and the
// cards stay beside it. Words appear when they are said. Without a cut-out the speaker fills the
// frame: nothing is drawn behind the head, big words go above it, the shot never shrinks and the
// blocks that need the studio (phone, wall) become side cards.

export type StudioLayoutPart = {
  n: number;
  role: "hook" | "point" | "cta";
  start_s: number;
  end_s: number;
  /** The words said in this part, with their times. */
  words: TimedWord[];
  choice: StudioChoice;
  /** Media labels (stock clips / photos) for this part, best first. */
  media: string[];
  /**
   * Is the speaker in this part, and where is the face (lib/speaker-track.ts). Absent = assume the
   * speaker at the video's face. Not present = the part plays the upload as it is.
   */
  speaker?: { present: boolean; face: FaceFit | null };
};

export type StudioLayout = Pick<StudioReelProps, "beats" | "whips" | "washes" | "shots" | "zooms" | "quiet" | "as_is">;

const W = 1080;
const H_FRAME = 1920;

/**
 * The speaker's size in each block (scaled from the bottom centre). Word blocks keep the speaker at
 * full size (17 Dec 2026, owner's comparison with the reference reel: a smaller speaker sank to the
 * bottom half and left the top of the frame empty); only the blocks with pictures above the head
 * make room for them.
 */
export const SHOT: Record<StudioChoice["block"], number> = {
  big_word: 1,
  kinetic: 1,
  reels: 0.92,
  wall: 0.8,
  phone: 0.62,
  photos: 1,
  number: 1,
  cards: 1,
  search_bar: 1,
  follow: 0.95,
};

/** Where the top of the head is on the raw picture: the face centre minus 0.78 face heights (hair). */
const HEAD_TOP = 0.78;

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A tiny seeded random (same video → same marks). */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** When `text` is said among `words` (its first word), else `fallback`. */
function saidAt(text: string | undefined, words: TimedWord[], fallback: number): number {
  const want = (text ?? "").split(/\s+/).map(normalizeToken).filter(Boolean);
  if (want.length === 0) return fallback;
  const have = words.map((w) => normalizeToken(w.text));
  for (let i = 0; i + want.length <= have.length; i++) if (want.every((w, j) => have[i + j] === w)) return words[i]!.start_s;
  return fallback;
}

/** The big word's size so it fits the frame (Archivo Black is about 0.66 em a letter). */
/**
 * Advance widths (em) of the big-word font, Archivo Black (assets/fonts/ArchivoBlack-Regular.ttf,
 * read from its hmtx table 17 Dec 2026). The old flat 0.66 em per letter was far too narrow for
 * wide letters (H N O 0.83, M 0.94, W 1.0): "POHANCHANE" came out 1094 px on a 1080 px frame and
 * was cut at both edges.
 */
const WIDE_EM: Record<string, number> = {
  A: 0.778, B: 0.778, C: 0.778, D: 0.778, E: 0.722, F: 0.667, G: 0.833, H: 0.833, I: 0.389, J: 0.667, K: 0.833, L: 0.667, M: 0.944,
  N: 0.833, O: 0.833, P: 0.722, Q: 0.833, R: 0.778, S: 0.722, T: 0.722, U: 0.833, V: 0.778, W: 1, X: 0.778, Y: 0.778, Z: 0.722,
  " ": 0.333, "%": 1, $: 0.667, "!": 0.333, "?": 0.611, ".": 0.333, ",": 0.333, "'": 0.278, "-": 0.333, "&": 0.889,
};
/** How wide a big word is in em, with the -0.04 em letter spacing StudioReel draws it with. */
export function wideWordEm(text: string): number {
  const letters = [...text.toUpperCase()];
  return letters.reduce((sum, ch) => sum + (WIDE_EM[ch] ?? (/\d/.test(ch) ? 0.667 : 0.85)), 0) - 0.04 * letters.length;
}
/**
 * The biggest font size (at most `max`) at which the word fits `width` px. Without `letter` the
 * real Archivo Black widths are used (every Wide / Heavy big word); `letter` = a flat em per letter
 * for the other fonts.
 */
export const fit = (text: string, max: number, width = 980, letter?: number) =>
  Math.floor(Math.min(max, width / Math.max(1, letter === undefined ? wideWordEm(text) : text.length * letter)));

/** The line, cut at a word so a search bar can type it (about 26 letters). */
function short(line: string, max = 26): string {
  const words = line.replace(/\s+/g, " ").trim().split(" ");
  let out = "";
  for (const w of words) {
    if ((out + " " + w).trim().length > max) break;
    out = (out + " " + w).trim();
  }
  return (out || line.slice(0, max)).replace(/[,;:]+$/, "");
}

/** Up to `n` longer words of the line for the small captions on cards (never one already used). */
function cardWords(words: TimedWord[], n: number, skip: string[]): string[] {
  const seen = new Set(skip.map(normalizeToken));
  const out: string[] = [];
  for (const w of [...words].sort((a, b) => b.text.length - a.text.length)) {
    const text = w.text.replace(/[^\p{L}\p{N}%$']+/gu, "");
    const key = normalizeToken(text);
    if (text.length < 3 || text.length > 12 || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= n) break;
  }
  return out;
}

/** Scattered + × ○ □ marks at the edges (2 or 3, seeded; the reference keeps them few). */
function marks(at: number, rand: () => number): StudioEl {
  const spots: [number, number][] = [
    [110, 330], [970, 300], [80, 700], [1000, 650], [100, 1000], [990, 1050], [540, 180], [960, 1250], [90, 1300],
  ];
  const chars = ["+", "×", "○", "□"] as const;
  const count = 2 + Math.floor(rand() * 2);
  const picked = [...spots].sort(() => rand() - 0.5).slice(0, count);
  return { kind: "marks", at, items: picked.map(([x, y], i) => ({ x, y, ch: chars[(i + Math.floor(rand() * 4)) % 4]!, red: rand() > 0.5 })) };
}

/** The words said between two times, for the fly-in line (at most 5). */
function flyWords(words: TimedWord[], from: number, to: number, max = 5): { text: string; at: number }[] {
  return words
    .filter((w) => w.start_s >= from - 0.05 && w.start_s < to)
    .slice(0, max)
    .map((w) => ({ text: w.text.replace(/[.,!?;:]+$/, ""), at: round(w.start_s) }));
}

/** The timed blocks, cuts, shot sizes and pushes for the whole video. */
export function layoutStudio(input: {
  parts: StudioLayoutPart[];
  face: FaceFit | null;
  cutout: boolean;
  /** What the follow bar types ("follow @handle", or the ask). */
  followText: string;
  /** When "follow" is said (the bar is clicked just after). */
  followAt?: number;
  seed: string;
}): StudioLayout {
  const videoFace = input.face ?? FACE_REF;
  const rand = seeded(input.seed);
  const beats: StudioBeat[] = [];
  const whips: number[] = [];
  const washes: number[] = [];
  const shots: StudioLayout["shots"] = [];
  const zooms: StudioLayout["zooms"] = [];
  const quiet: [number, number][] = [];
  const asIs: [number, number][] = [];
  let helixCount = 0;
  let lastHelix = -Infinity;

  input.parts.forEach((part, index) => {
    const s = round(part.start_s);
    const e = round(Math.max(part.end_s, part.start_s + 0.4));
    const dur = e - s;
    // No speaker in this part (owner, 17 Dec 2026: an upload can be any kind of video): the upload
    // plays as it is, full frame, with nothing drawn on it and no captions over its own picture.
    if (part.speaker && !part.speaker.present) {
      if (index > 0) whips.push(s);
      shots.push({ start: s, scale: 1 });
      asIs.push([s, e]);
      quiet.push([s, e]);
      beats.push({ start: s, end: e, els: [] });
      return;
    }
    // The face where it is in this part (the speaker may move, or sit elsewhere in another shot).
    const face = part.speaker?.face ?? videoFace;
    const c = part.choice;
    // The studio blocks need the cut-out speaker; without one they become side cards.
    const block = !input.cutout && (c.block === "phone" || c.block === "wall") ? (part.media.length >= 2 ? "reels" : "photos") : c.block;
    const scale = input.cutout ? SHOT[block] : 1;
    // The head at this shot size.
    const H = round(H_FRAME - (H_FRAME - (face.y - HEAD_TOP * face.size)) * scale);
    const X = round(clamp(540 + (face.x - 540) * scale, 420, 660));
    /** A time inside the part (never later than just before it ends). */
    const at = (offset: number) => round(clamp(s + offset, s, e - 0.25));
    const behind = input.cutout;
    const big = c.big ?? "";
    const bigAt = round(clamp(saidAt(big, part.words, s + Math.min(0.6, dur * 0.3)), s, e - 0.25));
    const labelAt = round(clamp(saidAt(c.label, part.words, s + 0.1), s, e - 0.25));
    const stickerAt = round(clamp(saidAt(c.sticker, part.words, bigAt + 0.4), s, e - 0.25));
    /**
     * A big word sits on the head: behind it with a cut-out, its letters ending a little into the
     * hair so the face never covers the word (the eyes are never behind it); above the head without
     * a cut-out. `room` shrinks a word that would not fit between the top of the frame and the head.
     */
    const brow = H + 0.12 * face.size * scale;
    const bigY = (_y: number, size: number) => (behind ? round(brow - 0.36 * size) : round(Math.max(230, H - size * 0.62)));
    const room = (size: number) => (behind ? Math.floor(Math.min(size, Math.max(90, (brow - 170) / 0.86))) : size);
    /**
     * A picture card of height `h` centred at `y`, moved below the big word when it would cover it
     * (17 Dec 2026, owner: in the reference the clips sit above or below the word, never on it).
     */
    const clearOfWord = (y: number, h: number, size: number) => {
      if (!big || !behind) return y;
      const top = bigY(0, size) - 0.42 * size - 16;
      const bottom = brow + 16;
      return y + h / 2 > top && y - h / 2 < bottom ? round(bottom + h / 2) : y;
    };
    /** The thin line just above a big word. */
    const labelY = (size: number) => round(bigY(0, size) - 0.36 * size - 52);
    /** The words said before the big word (the reference reels' "is going" over "VIRAL"), else the chosen line. */
    const leadWords = flyWords(part.words, s, bigAt, 4);
    const leadIn = leadWords.map((w) => w.text).join(" ") || c.label;
    // Each word of the thin line comes when it is said (only when the line is those words).
    const leadTimes = leadWords.length ? { times: leadWords.map((w) => w.at) } : {};
    // A part with a big word says its words through the thin line and the big word: no caption pill too.
    if (big) quiet.push([s, e]);
    const els: StudioEl[] = [];
    const card = c.card !== "none" ? c.card : undefined;
    // A part with no picture still gets a moving app card (owner, 17 Dec 2026): bars typing or a
    // document being clicked; neither claims anything the line did not say.
    // Only the card the director chose for what the line says (owner, 17 Dec 2026: no app card on
    // every part without a picture); the cards block always has one, a menu when none was chosen.
    const plain: "menu" | undefined = c.block === "cards" ? "menu" : undefined;

    if (index > 0) (block === "wall" || block === "photos" ? washes : whips).push(s);
    shots.push({ start: s, scale });

    switch (block) {
      case "big_word": {
        const size = room(fit(big.toUpperCase(), 230));
        els.push({ kind: "pixels", at: s, x: X, y: H + 170, spread: 360, count: 16, seed: `p${part.n}` });
        if (behind) els.push({ kind: "glow", at: at(0.1), x: X, y: H + 170, r: 560 });
        if (leadIn) els.push({ kind: "label", at: labelAt, style: "thin", text: leadIn, ...leadTimes, x: 150, y: behind ? labelY(size) : bigY(H - 160, size) - size * 0.75, size: 64 });
        if (big) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: bigY(H + 12, size), size, tone: "gloss", behind });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.5, e - 0.25)), x: X, y: bigY(H + 2, size), w: 990, h: 330, ghost: true });
        }
        if (c.sticker) els.push({ kind: "sticker", at: stickerAt, text: c.sticker, x: 230, y: H + 210, rotate: -9, style: "white" });
        if (card ?? plain) els.push({ kind: "card", at: at(bigAt - s + 0.25), card: (card ?? plain)!, x: 885, y: H + 250, w: 230, tilt: 6, tick: at(bigAt - s + 1.2) });
        els.push({ kind: "button", at: at(bigAt - s + 0.8), icon: "heart", x: 940, y: H + 490 });
        els.push(marks(at(0.3), rand));
        if (index === 0) zooms.push({ start: s, end: e, from: 1, to: 1.04 });
        else zooms.push({ start: bigAt, end: e, from: 1, to: 1.06, ease: "snap" });
        break;
      }
      case "kinetic": {
        const size = room(fit(big.toUpperCase(), 150, 900));
        els.push({ kind: "kinetic", at: s, until: big && !behind ? bigAt : e, y: big && behind ? labelY(size) : H - 120, size: 50, words: flyWords(part.words, s, big ? bigAt : e) });
        let landAt = bigAt;
        if (big) {
          const wordY = bigY(H + 20, size);
          // The brown-chair reel's move: the mouse flies in past the shoulder, up to the line of words,
          // and runs along the big word's place; the word is written under it letter by letter
          // (Bungee is about 0.72 em a letter), finishing as the word is said.
          const half = Math.min(490, (big.length * size * 0.72) / 2);
          const pressAt = round(Math.max(s + 0.35, Math.min(bigAt - 0.3, e - 0.9)));
          const releaseAt = round(Math.max(pressAt + 0.35, Math.min(bigAt + 0.3, e - 0.4)));
          const flyFrom = round(Math.max(s, pressAt - 0.75));
          const under = round(wordY + size * 0.28);
          els.push({ kind: "drag", at: flyFrom, path: [[1120, H + 380], [X + 260, H + 60], [X - half - 80, under - 150], [X - 20 - half, under]], pressAt, releaseAt, x1: X - 20 + half });
          els.push({ kind: "retro", at: pressAt, writeUntil: releaseAt, text: big.toUpperCase(), x: X - 20, y: wordY, size });
          landAt = releaseAt;
          els.push({ kind: "pixels", at: releaseAt, x: X, y: H + 120, spread: 420, count: 10, seed: `k${part.n}` });
        } else {
          els.push({ kind: "pointer", at: at(0.1), dur: 0.6, path: [[300, H - 260], [420, H - 150]], clicks: [] });
        }
        // A slow push while the words come, then a jolt when the big word lands (the brown-chair reel).
        zooms.push({ start: s, end: big ? bigAt : e, from: 1, to: 1.08 });
        // The jolt (and its deep hit) comes when the mouse lets go: the word is whole.
        if (big) zooms.push({ start: landAt, end: e, from: 1.08, to: 1.14, ease: "snap" });
        break;
      }
      case "reels": {
        const size = room(fit(big.toUpperCase(), 250));
        if (behind) els.push({ kind: "disc", at: at(0.02), x: X, y: H + 60, r: 380 });
        const flyUntil = big ? bigAt : at(dur * 0.4);
        els.push({ kind: "kinetic", at: s, until: flyUntil, y: big && behind ? labelY(size) : H - 200, size: 52, words: flyWords(part.words, s, flyUntil, 3) });
        if (big) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: bigY(H - 20, size), size, tone: "ink", behind });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.25, e - 0.25)), x: X, y: bigY(H - 25, size), w: 740, h: 290, ghost: true, tilt: 3 });
        }
        // The top cards start just under the word (never on it); the lower pair keeps its gap.
        const drop = clearOfWord(H + 200, 390 + 40, size) - (H + 200);
        const slots = [
          { x: 185, y: H + 200 + drop, tilt: -7, dir: 1 as const, off: 0.2 },
          { x: 895, y: H + 180 + drop, tilt: 7, dir: -1 as const, off: 0.4 },
          { x: 170, y: H + 610 + drop, tilt: 6, dir: -1 as const, off: Math.min(1.6, dur * 0.45) },
          { x: 910, y: H + 590 + drop, tilt: -6, dir: 1 as const, off: Math.min(1.8, dur * 0.5) },
        ];
        const count = Math.min(4, Math.max(2, part.media.length >= 3 ? 4 : 2));
        const captions = [big ? `*${big}` : undefined, ...cardWords(part.words, 3, [big])];
        // With the cut-out the cards fly once round the head (behind it, then in front past the chest,
        // never over the face) and the camera pulls back as they come (the reference reels); without
        // it they spin in on the spot.
        if (behind) zooms.push({ start: at(0.15), end: at(0.15) + 0.9, from: 1.1, to: 1 });
        els.push({
          kind: "reels",
          at: at(0.2),
          w: 250,
          h: 390,
          ...(behind ? { orbit: { cx: X, cy: round(headBox(face, scale).y1 + 0.3 * face.size * scale), rx: round(clamp(1.2 * face.size * scale, 300, 470)), ry: round(clamp(0.37 * face.size * scale, 90, 150)) } } : {}),
          items: slots.slice(0, count).map((slot, i) => ({
            src: part.media[i % part.media.length]!,
            x: slot.x,
            y: round(Math.min(slot.y, 1400)),
            tilt: slot.tilt,
            at: at(slot.off),
            dir: slot.dir,
            ...(captions[i] ? { caption: captions[i] } : {}),
          })),
        });
        if (c.sticker) els.push({ kind: "sticker", at: stickerAt, text: c.sticker, x: 840, y: H - 170, rotate: 10, style: "grey", size: 70 });
        els.push(marks(at(0.02), rand));
        break;
      }
      case "wall": {
        const dy = clamp(H - 877, -160, 160);
        const wallSize = room(fit(big.toUpperCase(), 170));
        const media = part.media.slice(0, 3);
        // The typing card needs words worth reading: two words or one of 5+ letters. A lone filler
        // like "ke" (17 Dec 2026: a card typed only "KE") falls back to the big word, else no card.
        const worth = (t?: string) => !!t && (t.trim().split(/\s+/).length >= 2 || t.trim().length >= 5);
        const cardText = [c.label, big].find(worth);
        const textLines = (cardText ?? "").toUpperCase().split(" ").filter(Boolean);
        const half = Math.ceil(textLines.length / 2);
        const text = [textLines.slice(0, half).join(" "), textLines.slice(half).join(" ")].filter(Boolean);
        const captions = [big ? `*${big}` : undefined, ...cardWords(part.words, 3, [big, c.label ?? ""])];
        const slots = [
          { x: 255, y: 330 + dy, w: 250, h: 330, off: 0.08 },
          { x: 830, y: 300 + dy, w: 240, h: 310, off: 0.33 },
          { x: 240, y: 690 + dy, w: 250, h: 300, off: 0.68 },
          { x: 850, y: 660 + dy, w: 250, h: 300, off: 0.98 },
        ];
        // Media cards first, the typing text card in the third place (or last when there are fewer clips).
        const order: ({ src: string; caption?: string } | { text: string[] })[] = [];
        media.forEach((src, i) => order.push({ src, ...(captions[i] ? { caption: captions[i] } : {}) }));
        if (text.length) order.splice(Math.min(2, order.length), 0, { text });
        const swapTo = part.media[3];
        els.push({
          kind: "wall",
          at: at(0.08),
          items: order.slice(0, 4).map((item, i) => ({
            ...slots[i]!,
            // A card on the word goes up above it when there is room there, else below it.
            y: (() => {
              const slot = slots[i]!;
              const below = clearOfWord(slot.y, slot.h + 24, wallSize);
              if (below === slot.y) return slot.y;
              const above = round(bigY(0, wallSize) - 0.42 * wallSize - 16 - (slot.h + 24) / 2);
              return above - slot.h / 2 >= 120 ? above : Math.min(below, 1700 - slot.h / 2);
            })(),
            at: at(slots[i]!.off),
            ...item,
            ...(i === 1 && swapTo && "src" in item ? { swap: swapTo, swapAt: at(dur * 0.55) } : {}),
          })),
        });
        if (big) els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: bigY(H + 23, wallSize), size: wallSize, tone: "gloss", behind });
        els.push(marks(at(0.08), rand));
        break;
      }
      case "phone": {
        const size = room(fit((big || "").toUpperCase(), 150, 900));
        const [a, ...rest] = part.media;
        els.push({
          kind: "collage",
          at: at(0.05),
          x: 540,
          y: 470,
          a: { src: a!, tag: (big || c.label || "").toUpperCase().slice(0, 16) },
          // The second phone always plays a feed when there are two clips or more (swiped like reels).
          b: { src: rest[0] ?? a!, tag: (c.label ?? "").toUpperCase().slice(0, 16), ...(rest.length >= 2 ? { feed: rest } : rest.length === 1 ? { feed: [rest[0]!, a!] } : {}) },
          nextAt: at(Math.min(1.2, dur * 0.5)),
          out: e,
        });
        if (big) els.push({ kind: "stack", at: at(0.12), top: c.label && c.label !== big ? c.label : "", main: big, under: "", x: 540, y: round(H - 146), size });
        els.push({ kind: "pointer", at: at(0.8), dur: 0.75, path: [[1060, 900], [880, 650]], clicks: [at(1.4)] });
        break;
      }
      case "photos": {
        const size = room(fit(big.toUpperCase(), 200));
        if (leadIn) els.push({ kind: "label", at: labelAt, style: "cursor", text: leadIn, ...leadTimes, x: 140, y: round(behind ? labelY(size) : Math.max(160, H - size * 1.4)) });
        if (big) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: bigY(H + 22, size), size, tone: "gloss", behind });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.4, e - 0.25)), x: X, y: bigY(H + 17, size), w: 1010, h: 290, ghost: true });
        }
        const items: Extract<StudioEl, { kind: "photos" }>["items"] = [
          { src: part.media[0]!, x: 170, y: round(H + 402), w: 280, h: 390, tilt: -7, at: at(0.8), from: "left" },
        ];
        if (part.media[1]) items.push({ src: part.media[1], x: 905, y: round(H + 372), w: 290, h: 390, tilt: 7, at: at(Math.min(1.5, dur * 0.5)), from: "right" });
        els.push({ kind: "photos", at: at(0.8), items });
        if (card) {
          els.push({ kind: "card", at: at(1.9), card, x: 900, y: round(Math.min(H + 742, 1450)), w: 170, tilt: 6, tick: at(2.6) });
          els.push({ kind: "pointer", at: at(1.95), dur: 0.75, path: [[1060, 1650], [920, round(Math.min(H + 762, 1470))]], clicks: [at(2.6)] });
        }
        els.push({ kind: "button", at: at(1.9), icon: "play", x: 150, y: round(Math.min(H + 672, 1450)) });
        els.push(marks(at(0.1), rand));
        break;
      }
      case "number": {
        const size = room(fit(big, 280, 900, 0.62));
        if (leadIn && leadIn !== big) els.push({ kind: "label", at: labelAt, style: "thin", text: leadIn, ...leadTimes, x: 200, y: round(behind ? labelY(size) : Math.max(160, H - size * 1.3)), size: 76 });
        if (behind) els.push({ kind: "pixelRing", at: at(0.03), x: X, y: H + 40, r: 400, band: 70 });
        if (big) els.push({ kind: "big", at: bigAt, text: big, y: bigY(H + 40, size), size, tone: "deep", italic: true, behind });
        // The underline only above the head: behind a cut-out it ran across the face (17 Dec 2026).
        if (!behind) els.push({ kind: "swoosh", at: at(bigAt - s + 0.2), x: X + 100, y: round(bigY(0, size) + size * 0.55), w: 420 });
        els.push({ kind: "pixels", at: bigAt, x: X, y: H, spread: 380, count: 12, seed: `n${part.n}` });
        zooms.push({ start: bigAt, end: e, from: 1, to: 1.06, ease: "snap" });
        break;
      }
      case "cards": {
        const size = room(fit(big.toUpperCase(), 220));
        if (behind) els.push({ kind: "glow", at: at(0.05), x: X, y: H + 150, r: 520 });
        if (leadIn) els.push({ kind: "label", at: labelAt, style: "cursor", text: leadIn, ...leadTimes, x: 140, y: round(behind ? labelY(size) : Math.max(160, H - size * 1.4)) });
        if (big) els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: bigY(H + 40, size), size, tone: "ink", behind });
        // The card the line is about (a chart only for growth: lib/studio-director.ts), else a moving
        // app card; never a blank one.
        els.push({ kind: "card", at: at(0.4), card: card ?? plain ?? "menu", x: 190, y: round(Math.min(H + 330, 1400)), w: 250, tilt: -6, tick: at(1.4) });
        els.push({ kind: "button", at: at(1.2), icon: "heart", x: 930, y: round(Math.min(H + 640, 1500)) });
        zooms.push({ start: s, end: e, from: 1, to: 1.07 });
        els.push(marks(at(0.2), rand));
        break;
      }
      case "search_bar": {
        const size = fit(big.toUpperCase(), 190);
        if (big) {
          const y = round(Math.max(300, H - 170));
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y, size, tone: "ink" });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.3, e - 0.25)), x: 540, y, w: 960, h: 290, ghost: true, tilt: -3 });
        }
        const barAt = at(0.3);
        els.push({ kind: "alert", at: barAt, typeEnd: round(Math.max(barAt + 0.4, e - 0.3)), text: short(part.words.map((w) => w.text).join(" ")), x: 540, y: 1720, w: 900 });
        els.push({ kind: "pointer", at: at(dur - 0.9), dur: 0.7, path: [[700, 1900], [880, 1740]], clicks: [at(dur - 0.2)] });
        quiet.push([barAt, e]);
        els.push(marks(at(0.2), rand));
        break;
      }
      case "follow": {
        const size = fit(big.toUpperCase(), 190);
        const y = round(Math.max(320, H - 260));
        if (big) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y, size, tone: "ink" });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.3, e - 0.25)), x: 540, y, w: 960, h: 290, ghost: true, tilt: -3 });
        }
        if (c.sticker) els.push({ kind: "sticker", at: stickerAt, text: c.sticker, x: 820, y: y + 190, rotate: 7, style: "white", size: 54 });
        const click = round(clamp((input.followAt ?? s + dur * 0.5) + 0.5, s + 0.6, e - 0.1));
        els.push({ kind: "follow", at: at(0.1), text: input.followText, clickAt: click, y: 1650 });
        // The end wall (the brown-chair reel): with clips, playing cards fly in from the camera around
        // the head, one after another, clear of the big word and the follow bar.
        if (part.media.length >= 2) {
          const top = clamp(y + size * 0.75, 420, 1100);
          const spots = [
            { x: 180, y: top + 120, w: 230, h: 310 },
            { x: 900, y: top + 60, w: 220, h: 300 },
            { x: 170, y: top + 500, w: 220, h: 290 },
            { x: 910, y: top + 450, w: 230, h: 310 },
          ].filter((spot) => spot.y + spot.h / 2 < 1560);
          els.push({ kind: "wall", at: at(0.2), items: part.media.slice(0, spots.length).map((src, i) => ({ ...spots[i]!, src, at: at(0.2 + i * 0.22) })) });
        }
        els.push({ kind: "pixelCorners", at: round(Math.min(click + 0.35, e - 0.1)), dur: 0.6 });
        els.push(marks(at(0.1), rand));
        quiet.push([s, e]);
        break;
      }
    }
    // Something new every couple of seconds (owner, 18 Dec 2026: "mostly just the head talking"):
    // what the line SAYS adds a second beat to the part.
    extras(els, { part, block, s, e, H, X, card });
    // The red helix over the speaker with a hand-drawn loop around them (owner, 18 Dec 2026: "in
    // every video"): on a word part with the full-size speaker, at most every 12 s, up to 3 times.
    const bodyOk = behind && scale === 1 && dur >= 2 && index > 0 && ["big_word", "kinetic", "cards", "number"].includes(block);
    if (bodyOk && helixCount < 3 && s - lastHelix >= 12) {
      const faceS = face.size * scale;
      const chin = H_FRAME - (H_FRAME - face.y) * scale + 0.62 * faceS;
      // It runs up the body from the lap, past the head and on through the word above it (the red
      // reel); it stays above the bottom strip (pin, people, week row at y 1700+).
      const top = round(Math.max(200, H - 0.7 * faceS));
      const bottom = round(Math.min(1600, chin + 3.2 * faceS));
      if (bottom - chin > 300) {
        const hAt = round(clamp(bigAt + 0.35, s + 0.6, e - 1));
        const out = round(Math.min(e - 0.05, hAt + 1.3));
        // A ring of red pixels bursts out from behind the speaker as it starts (the red reel's cut).
        els.push({ kind: "pixelRing", at: round(hAt - 0.1), x: X, y: round(chin + 0.4 * faceS), r: round(faceS * 1.7), band: 110 });
        els.push({ kind: "helix", at: hAt, out, x: X + 10, top, bottom, amp: round(faceS * 0.5) });
        helixCount++;
        lastHelix = s;
      }
    }
    // Nothing written on the head, no card on a card (owner, 17 Dec 2026): a word that would sit on
    // the head goes behind it (big words) or above it; cards that touch are moved apart.
    tidy(els, headBox(face, scale), behind);
    beats.push({ start: s, end: e, els });
  });

  return { beats, whips, washes, shots, zooms, quiet, as_is: asIs };
}

/** Words for people, for "2 dost" / "3 guests" (the count must be said right before one). */
const PEOPLE_WORDS = new Set(
  [
    "dost", "doston", "friends", "log", "logon", "loug", "bande", "bandon", "aadmi", "guests", "guest", "customers", "customer",
    "clients", "client", "bachay", "bachche", "bache", "students", "patients", "employees", "members", "followers", "bhai", "behnein",
    "designers", "partners", "founders", "users", "buyers", "logo",
  ].map(normalizeToken),
);
const COUNT_WORDS: Record<string, number> = { ek: 1, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10 };
/** Week and every-day words, for the calendar row. */
const WEEK_WORDS = /^(hafte|hafta|haftay|week|weeks|weekly|weekend|roz|rozana|daily|everyday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|itwar|jumma|juma)$/;

/** "2 doston" when a count is said right before a word for people, with when the count is said. */
function peopleSaid(words: TimedWord[]): { pill: string; at: number } | undefined {
  for (let i = 0; i + 1 < words.length; i++) {
    const a = normalizeToken(words[i]!.text);
    const count = /^\d{1,3}$/.test(a) ? Number(a) : COUNT_WORDS[a];
    const noun = words[i + 1]!.text.replace(/[^\p{L}]+/gu, "");
    if (count && count > 1 && PEOPLE_WORDS.has(normalizeToken(noun))) return { pill: `${count} ${noun.toLowerCase()}`, at: words[i]!.start_s };
  }
  return undefined;
}

/**
 * The part's second beat, from what is said (owner, 18 Dec 2026): people counted ("do doston" → a
 * row of people + "2 doston"), people named (name cards), a place (a map pin), a week or every day
 * (a calendar row), and the app card the director chose when the block did not show it. Each comes
 * when its words are said, a little after the main block. The bottom strip (below the captions)
 * holds one at a time; name cards take the sides, so the block's side pictures leave first.
 */
function extras(
  els: StudioEl[],
  ctx: { part: StudioLayoutPart; block: StudioChoice["block"]; s: number; e: number; H: number; X: number; card: Exclude<StudioChoice["card"], "none"> | undefined },
) {
  const { part, block, s, e, H } = ctx;
  if (block === "follow" || block === "search_bar" || e - s < 1.2) return;
  const when = (t: number) => round(clamp(t, s + 0.8, e - 0.6));
  const bottom: StudioEl[] = [];
  const people = peopleSaid(part.words);
  if (people) bottom.push({ kind: "people", at: when(people.at), x: 540, y: 1790, pill: people.pill });
  const place = part.choice.place;
  if (place) {
    const at = when(saidAt(place, part.words, s + 1));
    bottom.push({ kind: "pin", at, textAt: round(at + 0.2), x: 540, y: 1780, text: place.toUpperCase(), sub: "" });
  }
  const week = part.words.find((w) => WEEK_WORDS.test(normalizeToken(w.text)));
  if (week) bottom.push({ kind: "calendar", at: when(week.start_s), x: 540, y: 1780 });
  bottom.sort((a, b) => a.at - b.at);
  // One at a time, each shown at least 0.8 s: a later one waits, or is left out when the part ends first.
  const strip: StudioEl[] = [];
  for (const el of bottom) {
    const prev = strip.at(-1);
    if (prev) {
      const free = round(prev.at + 0.8);
      if (el.at < free) {
        if (free > e - 0.4) continue;
        el.at = free;
        if (el.kind === "pin") el.textAt = round(free + 0.2);
      }
      prev.until = el.at;
    }
    strip.push(el);
  }
  els.push(...strip);

  const names = (part.choice.names ?? []).slice(0, 2);
  if (names.length) {
    const times = names.map((n) => when(saidAt(n, part.words, s + 1)));
    const first = Math.min(...times);
    // The block's side pictures leave when the first name card comes in.
    for (const el of els) {
      if (el.kind === "photos" || el.kind === "reels" || el.kind === "wall" || el.kind === "card" || el.kind === "button" || el.kind === "collage") {
        el.until = round(Math.min(el.until ?? e, Math.max(el.at + 0.6, first)));
      }
    }
    const y = round(clamp(H + 430, 760, 1380));
    els.push({
      kind: "names",
      at: first,
      items: names.map((name, i) => ({ name, at: times[i]!, x: names.length === 1 ? 860 : i === 0 ? 200 : 880, y: round(y + i * 40), side: (names.length === 1 || i === 1 ? 1 : -1) as 1 | -1 })),
    });
    return;
  }
  // The director's app card, when the block itself did not show one.
  // Only on word blocks: the picture blocks already fill the sides.
  if (ctx.card && (block === "kinetic" || block === "number") && !els.some((el) => el.kind === "card")) {
    const at = when(s + Math.max(1.4, (e - s) * 0.45));
    els.push({ kind: "card", at, card: ctx.card, x: 190, y: round(Math.min(H + 360, 1400)), w: 230, tilt: -6, tick: round(Math.min(at + 0.9, e - 0.2)) });
  }
}

export type Box = { x0: number; x1: number; y0: number; y1: number };

/** The head (hair to chin) at a shot size, as the layout places it. */
export function headBox(face: FaceFit, scale: number): Box {
  const faceS = face.size * scale;
  const faceY = H_FRAME - (H_FRAME - face.y) * scale;
  const H = round(H_FRAME - (H_FRAME - (face.y - HEAD_TOP * face.size)) * scale);
  const X = round(clamp(540 + (face.x - 540) * scale, 420, 660));
  return { x0: X - faceS * 0.55, x1: X + faceS * 0.55, y0: H, y1: faceY + faceS * 0.62 };
}
const GAP = 14;
export const touches = (a: Box, b: Box, gap = 0) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
const around = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });

/** Where a word element is drawn (estimated from its letters; Wide and Heavy are about 0.7 em a letter). */
export function textBox(el: StudioEl): Box | null {
  switch (el.kind) {
    case "big":
      return around(el.x ?? 540, el.y, Math.min(1040, el.text.length * el.size * 0.7), el.size * 0.95);
    case "retro":
      return around(el.x, el.y, el.text.length * el.size * 0.72, el.size * 0.95);
    case "stack":
      return around(el.x, el.y, Math.max(el.main.length * el.size * 0.7, el.top.length * el.size * 0.2), el.size * 1.45);
    case "sticker": {
      const size = el.size ?? 56;
      return around(el.x, el.y, el.text.length * size * 0.62 + size * 0.8, size * 1.35);
    }
    case "label": {
      const size = el.size ?? 46;
      const w = el.text.length * size * 0.55 + (el.style === "cursor" ? size * 0.5 : 0);
      return (el.align ?? "left") === "left" ? { x0: el.x, x1: el.x + w, y0: el.y - size * 0.7, y1: el.y + size * 0.7 } : around(el.x, el.y, w, size * 1.4);
    }
    case "kinetic": {
      const size = el.size ?? 48;
      return { x0: 60, x1: 1020, y0: el.y - size * 0.9, y1: el.y + size * 0.9 };
    }
    default:
      return null;
  }
}

const moveText = (el: StudioEl, dy: number) => {
  if ("y" in el && typeof el.y === "number") (el as { y: number }).y = round(el.y + dy);
};

/** The picture cards of a part, each with its box and a way to move it up or down. */
export function cardBoxes(els: StudioEl[]): { box: Box; move: (dy: number) => void }[] {
  const out: { box: Box; move: (dy: number) => void }[] = [];
  for (const el of els) {
    if (el.kind === "card") {
      const w = el.w ?? 260;
      out.push({ box: around(el.x, el.y, w * 1.05, w * 0.88), move: (dy) => (el.y = round(el.y + dy)) });
    } else if (el.kind === "button") {
      out.push({ box: around(el.x, el.y, 120, 120), move: (dy) => (el.y = round(el.y + dy)) });
    } else if (el.kind === "wall" || el.kind === "photos") {
      for (const it of el.items) out.push({ box: around(it.x, it.y, it.w * 1.04, it.h * 1.04), move: (dy) => (it.y = round(it.y + dy)) });
    } else if (el.kind === "names") {
      for (const it of el.items) out.push({ box: around(it.x, it.y, 330, 400), move: (dy) => (it.y = round(it.y + dy)) });
    } else if (el.kind === "reels") {
      for (const it of el.items) out.push({ box: around(it.x, it.y, el.w * 1.08, el.h * 1.04), move: (dy) => (it.y = round(it.y + dy)) });
    }
  }
  return out;
}

/**
 * Words off the head, cards off each other and off the face. A big word on the head goes behind it
 * (with a cut-out); any other word moves above the head, or below the chin when there is no room
 * above. A card that touches an earlier card (or the face) moves down past it, or up when it would
 * leave the frame. Mutates `els`.
 */
function tidy(els: StudioEl[], head: Box, cutout: boolean) {
  for (const el of els) {
    if (el.behind || el.kind === "follow") continue;
    // Red squares, loops and underlines that would cross the face go behind the speaker too.
    if (cutout && el.kind === "pixels" && touches(around(el.x, el.y, el.spread * 2, el.spread * 2), head)) {
      el.behind = true;
      continue;
    }
    if (cutout && el.kind === "loop" && el.y - el.h / 2 >= head.y1 - 1) continue;
    if (cutout && el.kind === "loop" && touches(around(el.x, el.y, el.w, el.h), head)) {
      el.behind = true;
      continue;
    }
    const box = textBox(el);
    if (!box || !touches(box, head)) continue;
    if (cutout && (el.kind === "big" || el.kind === "retro")) {
      el.behind = true;
      continue;
    }
    const up = head.y0 - GAP - box.y1;
    if (box.y0 + up >= 110) moveText(el, up);
    else moveText(el, head.y1 + GAP - box.y0);
  }
  const face: Box = { x0: head.x0 + 20, x1: head.x1 - 20, y0: head.y0 + (head.y1 - head.y0) * 0.3, y1: head.y1 };
  // A word behind the head still shows above it: a card in front must not cover it either.
  const words = els.map(textBox).filter((b): b is Box => b !== null);
  const placed: Box[] = [face, ...words];
  for (const card of cardBoxes(els)) {
    for (let round_ = 0; round_ < 4; round_++) {
      const hit = placed.find((b) => touches(card.box, b, GAP));
      if (!hit) break;
      const down = hit.y1 + GAP - card.box.y0;
      const up = hit.y0 - GAP - card.box.y1;
      const dy = card.box.y1 + down <= 1880 ? down : card.box.y0 + up >= 60 ? up : 0;
      if (dy === 0) break;
      card.move(dy);
      card.box = { ...card.box, y0: card.box.y0 + dy, y1: card.box.y1 + dy };
    }
    placed.push(card.box);
  }
}

/** Part words: the caption words whose start falls inside [start, end). */
export function wordsIn(words: TimedWord[], start: number, end: number): TimedWord[] {
  return words.filter((w) => w.start_s >= start - 0.05 && w.start_s < end);
}

export { W as STUDIO_W };
