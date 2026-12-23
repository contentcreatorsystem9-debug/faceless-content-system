import type { TimedWord } from "@/lib/broll";
import { headInPart, maskCoverage, masksIn, type PersonMask } from "@/lib/person-mask";
import { fixedWord, type PlacedWord, type WordFix, type WordSpot } from "@/lib/word-fix";
import { placedSpots, type CardPlace, type CardShow, type PlacedCards } from "@/lib/card-fix";
export { WORD_FIX_LIMITS, WORD_PLACES, type WordFix, type WordPlace } from "@/lib/word-fix";
import { normalizeToken } from "@/lib/captions";
import { crispFirst, isPictureStyle, pictureShow, speakDuring, type PictureStyle } from "@/lib/picture-shows";
import type { StudioChoice } from "@/lib/studio-director";
import { CLOCK_ANGLES, CLOCK_CARD_SCALE, clockCircle, onClock, type StudioBlock } from "@/lib/studio-blocks";
import { CLASSIC_LOOKS, roundCards, tempoOf, type CutLook, type FontLook, type StudioLooks } from "@/lib/studio-looks";
import { FACE_REF, type FaceFit } from "@/lib/templates";
import type { StudioBeat, StudioEl, StudioReelProps, WordIconName } from "@/remotion/studio/StudioReel";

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

export type StudioLayout = Pick<StudioReelProps, "beats" | "whips" | "washes" | "shots" | "zooms" | "quiet" | "as_is" | "cuts" | "camera" | "texture" | "fonts" | "tempo" | "blurs" | "drop"> & {
  /** How full the video is (owner, 18 Dec 2026: never mostly the head talking): checked and filled. */
  /** parts_measured / words_moved: the self-check with the real cut-out (lib/person-mask.ts). */
  busy: { longest_gap_s: number; per_10s: number; filled: number; parts_measured: number; words_moved: number };
  /** Where the system put each part's big word, before any hand fix (the QA box shows it). */
  word_places: PlacedWord[];
  /** How each part with pictures showed them (the QA box "Cards on screen" shows it). */
  card_places: PlacedCards[];
  /** Each part's big word as the system placed it (before any hand fix) and the head it was placed by: the QA preview moves it like the video. */
  word_spots: { part: number; head: Box; word: WordSpot }[];
};

/** The longest time with nothing new on screen in a part with the speaker (else a small piece is added). */
export const MAX_QUIET_S = 2.2;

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
  /** The looks chosen for this video (lib/studio-looks.ts); absent = the classic look. */
  looks?: StudioLooks;
  /**
   * The cut-out speaker's real shape, twice a second (lib/person-mask.ts): the self-check measures the
   * head and how much of each big word the person hides, instead of trusting the estimate.
   */
  masks?: PersonMask[];
  /** The team's own fixes from the QA box "Words on screen" (no AI): they win over the automatic place. */
  wordFixes?: WordFix[];
  /** QA box "Cards on screen": how the team wants a part's pictures shown (its hidden pictures are already left out of `media`). */
  cardShows?: { part: number; show: CardShow; place?: CardPlace }[];
  /** Media labels big enough to fill the whole screen without going soft (lib/picture-shows.ts fillsScreen). */
  crisp?: string[];
}): StudioLayout {
  const videoFace = input.face ?? FACE_REF;
  const looks = input.looks ?? CLASSIC_LOOKS;
  const cuts: NonNullable<StudioLayout["cuts"]> = [];
  let cutTurn = 0;
  let wordTurn = 0;
  let filled = 0;
  let quietGap = 0;
  let events = 0;
  /** A cut into a part, in this video's turn of cut looks. */
  const cutAt = (at: number, quiet: boolean) => {
    if (quiet) return void washes.push(at);
    const kind: CutLook = looks.cuts[cutTurn++ % looks.cuts.length]!;
    if (kind === "whip") whips.push(at);
    else if (kind === "flash") washes.push(at);
    else if (kind === "pixel") {
      whips.push(at);
      pixelCuts.push(at);
    } else cuts.push({ at, kind });
  };
  const pixelCuts: number[] = [];
  const rand = seeded(input.seed);
  const beats: StudioBeat[] = [];
  const whips: number[] = [];
  const washes: number[] = [];
  const shots: StudioLayout["shots"] = [];
  const zooms: StudioLayout["zooms"] = [];
  const quiet: [number, number][] = [];
  const asIs: [number, number][] = [];
  let helixCount = 0;
  let wordsMoved = 0;
  const wordPlaces: PlacedWord[] = [];
  const cardPlaces: PlacedCards[] = [];
  const wordSpots: StudioLayout["word_spots"] = [];
  let partsMeasured = 0;
  let lastHelix = -Infinity;
  // The helix is in every video with the cut-out (owner, 18 Dec 2026). Usually on a word part of 2 s
  // or more; when a short video has none, its longest part with the full-size speaker takes it.
  const HELIX_BLOCKS: StudioChoice["block"][] = ["big_word", "kinetic", "cards", "number"];
  const speakerHere = (p: StudioLayoutPart) => !p.speaker || p.speaker.present;
  const usual = (p: StudioLayoutPart, i: number) => i > 0 && p.end_s - p.start_s >= 2 && HELIX_BLOCKS.includes(p.choice.block) && speakerHere(p);
  const helixFallback = (() => {
    if (!input.cutout || input.parts.some(usual)) return -1;
    const open = input.parts
      .map((p, i) => ({ i, d: p.end_s - p.start_s, ok: speakerHere(p) && SHOT[p.choice.block] === 1 && p.choice.block !== "follow" && p.choice.block !== "search_bar" }))
      .filter((c) => c.ok && c.d >= 1);
    const later = open.filter((c) => c.i > 0);
    return ([...(later.length ? later : open)].sort((a, b) => b.d - a.d)[0]?.i ?? -1);
  })();

  // The turning cards (the clock circle) come ONCE a video (owner, 18 Dec 2026: "baar baar ye style
  // na aaye, bas aik baar, us scene mein jahan sahi lage"): in the part with the most pictures and the
  // most time to go round and stay. The wall of cards also comes once. Every other picture part shows
  // one or two pictures, taking turns ("kabhi 1, kabhi 2, hamesha 4 nahi").
  const wantedBlock = (p: (typeof input.parts)[number]): StudioBlock =>
    !input.cutout && (p.choice.block === "phone" || p.choice.block === "wall") ? (p.media.length >= 2 ? "reels" : p.media.length === 1 ? "photos" : "kinetic") : p.choice.block;
  const clockPart =
    input.parts
      .map((p, i) => ({ i, pics: p.media.length, d: p.end_s - p.start_s, ok: wantedBlock(p) === "reels" && (!p.speaker || p.speaker.present) }))
      .filter((c) => c.ok && c.d >= REELS_MIN_S)
      .sort((a, b) => b.pics - a.pics || b.d - a.d)[0]?.i ?? -1;
  let wallShown = false;
  let fewerTurn = 0;

  // The 3D mouse that writes the big word letter by letter (the "kinetic" block) comes ONCE a video,
  // always (owner, 19 Dec 2026: "mouse ke saath likhne wali animation kyun nahi aati"; before, it came
  // only when the director happened to pick that block, and then every time it did). It takes the big
  // word part with the most time before the word is said (the mouse needs about a second to fly in and
  // write); the writing may run on a little after the word is said. A part the director already gave
  // the mouse wins a tie.
  const WRITE_PART_S = 1.8;
  const writePart = (() => {
    const fits = input.parts
      .map((p, i) => {
        const big = (p.choice.big ?? "").trim();
        const said = saidAt(big, p.words, p.start_s + Math.min(0.6, (p.end_s - p.start_s) * 0.3));
        const kind = wantedBlock(p);
        return { i, lead: said - p.start_s, tail: p.end_s - said, mine: kind === "kinetic", ok: big.length >= 2 && speakerHere(p) && (kind === "big_word" || kind === "kinetic") && !input.cardShows?.some((f) => f.part === p.n && f.show !== "auto") };
      })
      .filter((c) => c.ok && c.lead + c.tail >= WRITE_PART_S && c.tail >= 0.5);
    // A middle part first (the hook's word lands at once); the hook only when no other part fits.
    const middle = fits.filter((c) => c.i > 0);
    return (middle.length ? middle : fits).sort((a, b) => Math.min(b.lead, 2) - Math.min(a.lead, 2) || Number(b.mine) - Number(a.mine))[0]?.i ?? -1;
  })();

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
    const asked = wantedBlock(part);
    // The pictures this part shows (fewer when it gives way to the once-a-video blocks above).
    let pics = part.media;
    const fewer = (): StudioBlock => {
      fewerTurn += 1;
      pics = part.media.slice(0, fewerTurn % 2 === 1 ? 2 : 1);
      return pics.length ? "photos" : "kinetic";
    };
    // The clock circle only in its one part, which also has the time to go round AND stay (owner,
    // 18 Dec 2026: in a 2 s part the cards went round and left without ever stopping).
    let block: StudioBlock = asked;
    if (asked === "reels" && index !== clockPart) block = fewer();
    else if (asked === "wall") {
      if (wallShown) block = fewer();
      else wallShown = true;
    }
    // The team's own choice in the QA box "Cards on screen" wins over the rules above.
    const shown = input.cardShows?.find((f) => f.part === part.n)?.show;
    let style: PictureStyle | null = null;
    if (shown && shown !== "auto" && part.media.length > 0) {
      pics = part.media;
      // A part too short to turn and stop shows two pictures instead of the circle.
      if ((shown === "circle" || shown === "wall") && part.media.length >= 2 && (shown === "wall" || dur >= REELS_MIN_S)) block = shown === "wall" && input.cutout ? "wall" : "reels";
      else if (shown === "two" || shown === "one" || shown === "circle" || shown === "wall") {
        block = "photos";
        pics = part.media.slice(0, shown === "one" ? 1 : 2);
      } else if (isPictureStyle(shown)) {
        // The phone and the photos stand where the side photos do; the full screen clip goes over a word part.
        style = shown;
        block = shown === "full" ? (c.big ? "big_word" : "kinetic") : "photos";
      } else if (shown === "none") block = c.big ? "big_word" : "kinetic";
    }
    // The writing mouse only in its one part; another big word part lands as a big word.
    if (index === writePart) block = "kinetic";
    else if (block === "kinetic" && (c.big ?? "").trim()) block = "big_word";
    if (part.media.length > 0) {
      const how: PlacedCards["show"] =
        style ?? (block === "reels" ? "circle" : block === "wall" ? "wall" : block === "phone" ? "phone" : block === "photos" ? (pics.length >= 2 ? "two" : "one") : "none");
      cardPlaces.push({ part: part.n, show: how });
    }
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

    if (index > 0) cutAt(s, block === "wall" || block === "photos");
    shots.push({ start: s, scale });

    switch (block) {
      case "big_word": {
        const size = room(fit(big.toUpperCase(), 230));
        els.push({ kind: "pixels", at: s, x: X, y: H + 170, spread: 360, count: 16, seed: `p${part.n}` });
        if (behind) els.push({ kind: "glow", at: at(0.1), x: X, y: H + 170, r: 560 });
        if (leadIn) els.push({ kind: "label", at: labelAt, style: "thin", text: leadIn, ...leadTimes, x: 150, y: behind ? labelY(size) : bigY(H - 160, size) - size * 0.75, size: thinSize(leadIn, 150, 64) });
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
          // At least 0.7 s of writing (a word said early is finished a little after it is said).
          const pressAt = round(Math.max(s + 0.35, Math.min(bigAt - 0.3, e - 1.2)));
          const releaseAt = round(Math.min(e - 0.4, Math.max(pressAt + 0.7, bigAt + 0.3)));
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
        // The owner's clock circle (C5, 18 Dec 2026): the cards go once round the head and STAY on the
        // circle round it, two above and two below ("gol ghoom kar wahi pe ruk jayein", never sliding
        // down to the bottom). The big word sits ABOVE the upper cards so no card covers it.
        const ring = headRing(face, scale);
        const circle = clockCircle(ring);
        const count = Math.min(4, Math.max(2, part.media.length >= 3 ? 4 : 2)) as 2 | 4;
        const cardH = 390;
        const halfW = (250 * CLOCK_CARD_SCALE) / 2;
        const stops = CLOCK_ANGLES[count].map((deg, i) => {
          const at_ = onClock(ring, circle, (deg * Math.PI) / 180);
          return {
            x: round(clamp(at_.x, halfW + 30, 1080 - halfW - 30)),
            y: round(at_.y),
            // Straight (owner, 19 Dec 2026: "tirchi kyun hai, seedhe"): no tilt.
            tilt: 0,
            // The four go round together, a breath apart so they read as four.
            off: 0.2 + i * 0.08,
          };
        });
        const upperTop = Math.min(...stops.map((st) => st.y - cardH / 2));
        // The big word above the upper cards; smaller when there is little room, none when there is none.
        let size = room(fit(big.toUpperCase(), 250));
        const wordFloor = upperTop - 20;
        if (big && wordFloor - 0.84 * size < 110) size = Math.floor((wordFloor - 110) / 0.84);
        const showBig = !!big && size >= 90;
        const wordY = showBig ? round(Math.min(bigY(H - 20, size), wordFloor - 0.42 * size)) : 0;
        if (behind) els.push({ kind: "disc", at: at(0.02), x: X, y: H + 60, r: 380 });
        const flyUntil = showBig ? bigAt : at(dur * 0.4);
        const kineticY = showBig ? round(wordY - 0.36 * size - 52) : round(Math.max(150, upperTop - 60));
        els.push({ kind: "kinetic", at: s, until: flyUntil, y: kineticY, size: 52, words: flyWords(part.words, s, flyUntil, 3) });
        if (showBig) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y: wordY, size, tone: "ink", behind: behind && wordY + 0.42 * size > ring.cy - (ring.ry + 60) });
          els.push({ kind: "loop", at: round(Math.min(bigAt + 0.25, e - 0.25)), x: X, y: wordY - 5, w: 740, h: 290, ghost: true, tilt: 3 });
        }
        const captions = [showBig ? `*${big}` : undefined, ...cardWords(part.words, 3, [big])];
        if (behind) zooms.push({ start: at(0.15), end: at(0.15) + 0.9, from: 1.1, to: 1 });
        els.push({
          kind: "reels",
          at: at(0.2),
          w: 250,
          h: cardH,
          orbit: ring,
          items: stops.map((st, i) => ({
            src: part.media[i % part.media.length]!,
            x: st.x,
            y: st.y,
            tilt: st.tilt,
            at: at(st.off),
            dir: 1 as const,
            // As the scene allows (owner, 19 Dec 2026: "scene chhota ho to kam ghoomay aur ruk jaye,
            // scene ke hisaab se"): always the same calm speed (a whole round takes 2.4 s), so a short
            // part turns the cards only part of the way round, then they STOP and stay before it ends.
            fly: clockFly(e - at(st.off), dur),
            turn: round(clockFly(e - at(st.off), dur) / CLOCK_ROUND_S),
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
        const used = slots.slice(0, Math.min(4, order.length));
        // The cards stay ONE group (owner, 18 Dec 2026: "koi card alag na lage", a card had gone up
        // alone over the word, half out of the frame): when a card would sit on the big word, the
        // whole wall moves down together, as far as the frame allows; never one card on its own.
        const push = Math.max(0, ...used.map((slot) => clearOfWord(slot.y, slot.h + 24, wallSize) - slot.y));
        const space = Math.max(0, 1700 - Math.max(...used.map((slot) => slot.y + slot.h / 2)));
        // ...and never above the frame's top (a high face pulls the wall up).
        const lift = Math.max(0, 110 - Math.min(...used.map((slot) => slot.y - slot.h / 2)));
        const shift = Math.max(Math.min(push, space), lift);
        els.push({
          kind: "wall",
          at: at(0.08),
          items: order.slice(0, 4).map((item, i) => ({
            ...slots[i]!,
            y: round(slots[i]!.y + shift),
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
        // Too few clips (a line about a phone with none): drawn posts with the line's own words fill
        // the feed ("design:<word>", drawn in StudioReel), so the phone still scrolls.
        const drawn = [big, ...cardWords(part.words, 3, [big])].filter(Boolean).map((w) => `design:${w}`);
        const filled = part.media.length >= 2 ? part.media : [...part.media, ...drawn].slice(0, 3);
        const media = filled.length ? filled : [`design:${c.label || "watch"}`];
        const [a, ...rest] = media;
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
        if (style) {
          els.push(...pictureShow(style, { media: pics, tags: photoWords(part) }, { s, e, head: headBox(face, scale), side: part.n % 2 ? -1 : 1 }), marks(at(0.1), rand));
          break;
        }
        const items: Extract<StudioEl, { kind: "photos" }>["items"] = [
          { src: pics[0]!, x: 170, y: round(H + 402), w: 280, h: 390, tilt: -7, at: at(0.8), from: "left" },
        ];
        if (pics[1]) items.push({ src: pics[1], x: 905, y: round(H + 372), w: 290, h: 390, tilt: 7, at: at(Math.min(1.5, dur * 0.5)), from: "right" });
        // The team's place for one or two pictures (QA box "Cards on screen").
        const teamFix = input.cardShows?.find((f) => f.part === part.n);
        const placed = teamFix && (teamFix.show === "two" || teamFix.show === "one") ? placedSpots(teamFix.place, items.length) : null;
        if (placed) placed.forEach((spot, k) => Object.assign(items[k]!, spot, { from: spot.x < 540 ? "left" : "right" }));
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
        if (leadIn && leadIn !== big) els.push({ kind: "label", at: labelAt, style: "thin", text: leadIn, ...leadTimes, x: 200, y: round(behind ? labelY(size) : Math.max(160, H - size * 1.3)), size: thinSize(leadIn, 200, 76) });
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
        // The mouse flies in, clicks the card, and the line's own word is typed under it (owner, 18 Dec
        // 2026: "mouse animation achi ho, card click, text written").
        const cardY = round(Math.min(H + 330, 1400));
        const typed = (cardWords(part.words, 1, [big])[0] ?? big ?? "").slice(0, 14);
        els.push({ kind: "card", at: at(0.4), card: card ?? plain ?? "menu", x: 190, y: cardY, w: 250, tilt: -6, tick: at(1.4), ...(typed ? { text: typed } : {}) });
        els.push({ kind: "pointer", at: at(0.65), dur: 0.85, path: [[640, 1820], [420, cardY + 260], [240, cardY + 40]], clicks: [at(1.4)] });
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
        // The ask word (FOLLOW, SHARE...) big and behind the head, like the other big words (owner,
        // 19 Dec 2026: it was small above the head and hard to see).
        const size = room(fit(big.toUpperCase(), 230));
        const y = behind ? bigY(H + 12, size) : round(Math.max(320, H - 260));
        if (big) {
          els.push({ kind: "big", at: bigAt, text: big.toUpperCase(), y, size, tone: "gloss", behind });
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
    const bodyOk = behind && scale === 1 && ((dur >= 2 && index > 0 && HELIX_BLOCKS.includes(block)) || index === helixFallback);
    if (bodyOk && helixCount < 3 && s - lastHelix >= 12) {
      const faceS = face.size * scale;
      const chin = H_FRAME - (H_FRAME - face.y) * scale + 0.62 * faceS;
      // It runs up the body from the lap, past the head and on through the word above it (the red
      // reel); it stays above the bottom strip (pin, people, week row at y 1700+).
      const top = round(Math.max(200, H - 0.7 * faceS));
      const bottom = round(Math.min(1600, chin + 3.2 * faceS));
      if (bottom - chin > 300) {
        const early = s + Math.min(0.6, dur * 0.3);
        const hAt = round(clamp(bigAt + 0.35, early, Math.max(early, e - 1)));
        const out = round(Math.min(e - 0.05, hAt + 1.3));
        // A ring of red pixels bursts out from behind the speaker as it starts (the red reel's cut).
        els.push({ kind: "pixelRing", at: round(hAt - 0.1), x: X, y: round(chin + 0.4 * faceS), r: round(faceS * 1.7), band: 110 });
        els.push({ kind: "helix", at: hAt, out, x: X + 10, top, bottom, amp: round(faceS * 0.5), style: looks.helix });
        helixCount++;
        lastHelix = s;
      }
    }
    // This video's looks: big words land in turn in the chosen ways, the reel cards go once round the
    // head (owner's clock circle, C5), a pixel cut brings its red corners.
    for (const el of els) {
      if (el.kind === "big") el.entry = looks.words[wordTurn++ % looks.words.length];
      // Always once round the head (owner's rule and choice); with or without the cut-out.
      if (el.kind === "reels") el.motion = el.orbit ? roundCards(looks.cards) : "spin";
    }
    if (pixelCuts.includes(s)) els.push({ kind: "pixelCorners", at: s, dur: 0.6 });
    if (style === "full") {
      els.push(...pictureShow("full", { media: crispFirst(pics, input.crisp), tags: [] }, { s, e, head: headBox(face, scale), side: 1, ...(big ? { bigAt } : {}) }));
      const clip = els.at(-1)!;
      if (clip.kind === "full") quiet.splice(0, quiet.length, ...speakDuring(quiet, clip.at, clip.out));
    }
    // Small animated icons for the things said (owner, 18 Dec 2026: "small animated icons har jagah"),
    // each when its word is said, beside the head, never on it (tidy moves them off cards).
    if (block !== "follow") els.push(...wordIcons(part.words, { s, e, H, X, part: part.n }));
    // Never mostly the head talking (owner, 18 Dec 2026): a stretch longer than MAX_QUIET_S with
    // nothing new gets a small piece (a button popping, a burst of pixels, marks), away from the face.
    const fill = fillQuiet(els, { s, e, H, X, part: part.n, seed: input.seed });
    filled += fill.added;
    quietGap = Math.max(quietGap, fill.longest);
    events += fill.events;
    // Nothing written on the head, no card on a card (owner, 17 Dec 2026): a word that would sit on
    // the head goes behind it (big words) or above it; cards that touch are moved apart.
    // The self-check: with the cut-out's real shape, the head is where the person really is and a big
    // word behind the speaker counts as hidden by every part of the person (hair, shoulders, a hand).
    const seen = behind && input.masks?.length ? masksIn(input.masks, s, e) : [];
    const realHead = seen.length ? headInPart(seen, scale, face.size) : null;
    if (realHead) partsMeasured++;
    const estimate = headBox(face, scale);
    const head = realHead ? { x0: Math.min(estimate.x0, realHead.x0), x1: Math.max(estimate.x1, realHead.x1), y0: realHead.y0, y1: Math.max(realHead.y1, Math.min(estimate.y1, realHead.y1 + 80)) } : estimate;
    const hiddenOf = (box: Box) => Math.max(hiddenByHead(box, hairBox(head)), ...seen.map((m) => maskCoverage(box, m, scale)));
    wordsMoved += tidy(els, head, behind, looks.fonts, hiddenOf);
    const placed = placeOfWord(els, head);
    if (placed) wordPlaces.push({ part: part.n, place: placed });
    const firstBig = els.find((el) => BIG_KINDS.has(el.kind));
    if (firstBig && (firstBig.kind === "big" || firstBig.kind === "retro" || firstBig.kind === "stack")) {
      wordSpots.push({ part: part.n, head: { ...head }, word: { kind: firstBig.kind, x: firstBig.x ?? 540, y: firstBig.y, size: firstBig.size, behind: firstBig.kind === "big" && firstBig.behind === true } });
    }
    const fix = input.wordFixes?.find((f) => f.part === part.n);
    beats.push({ start: s, end: e, els: fullOnTop(fix ? applyWordFix(els, fix, head) : els) });
  });

  const total = input.parts.length ? input.parts.at(-1)!.end_s - input.parts[0]!.start_s : 0;
  return {
    beats,
    whips,
    washes,
    shots,
    zooms,
    quiet,
    as_is: asIs,
    cuts,
    camera: looks.camera,
    texture: looks.texture,
    fonts: looks.fonts,
    tempo: tempoOf(looks.pace),
    busy: { longest_gap_s: round(quietGap), per_10s: total > 0 ? round((events / total) * 10) : 0, filled, parts_measured: partsMeasured, words_moved: wordsMoved },
    word_places: wordPlaces,
    card_places: cardPlaces,
    word_spots: wordSpots,
  };
}

/**
 * The thin italic line starts at `x` and must end inside the frame (18 Dec 2026: "Assalam alaikum
 * friends Agar" ran off the right edge): smaller letters for a long line (about 0.56 em a letter).
 */
export function thinSize(text: string, x: number, size: number): number {
  return Math.max(34, Math.min(size, Math.floor((1040 - x) / (Math.max(1, text.length) * 0.56))));
}

/**
 * Which small icon a said word brings (Roman Urdu and English; the word's start, lower case, no
 * marks). First match wins; a word not in the list brings none.
 */
const WORD_ICONS: [RegExp, WordIconName][] = [
  [/^(waqt|time|ghanta|ghante|minute|minutes|jaldi|fauran|der|late)$/, "clock"],
  [/^(raat|neend|sona|sone|sleep|night)$/, "moon"],
  [/^(subah|dhoop|sun|morning|garmi|summer)$/, "sun"],
  [/^(paisa|paise|paison|rupay|rupaye|rupees|rupee|dollar|dollars|kamai|income|salary|price|qeemat|keemat|sasta|mehnga|invest|investment|bachat|savings|save|budget|loan|profit|munafa)$/, "coin"],
  [/^(ghar|house|home|makan|makaan|plot|marla|kanal|flat|apartment|property)$/, "house"],
  [/^(phone|mobile|app|apps|call|calls)$/, "phone"],
  [/^(pyar|pyaar|dil|love|mohabbat|ishq|family|ammi|maa|abbu)$/, "heart"],
  [/^(sehat|health|doctor|dawai|dawa|bukhar|bimari|beemari|hospital|medicine|fitness|workout|gym)$/, "pulse"],
  [/^(khana|khane|biryani|food|recipe|chai|breakfast|lunch|dinner|roti)$/, "food"],
  [/^(paani|pani|water|doodh|milk|juice)$/, "drop"],
  [/^(idea|ideas|tareeqa|tariqa|tareeqe|soch|tip|tips|trick|secret|raaz)$/, "bulb"],
  [/^(grow|growth|barh|badh|tarakki|taraqqi|sales|viral|views|followers|double|results)$/, "chart"],
  [/^(best|top|behtareen|star|number1|perfect|success|kamyabi|kamiyabi)$/, "star"],
  [/^(trend|trending|hot|fire|aag|garam)$/, "fire"],
  [/^(comment|comments|message|dm|chat|baat|baatein|bolo|poochho|pucho|question|sawal|sawaal)$/, "chat"],
  [/^(qanoon|legal|law|lawyer|wakeel|court|hifazat|safe|safety|insurance|contract|rights|haq)$/, "shield"],
  [/^(seekho|seekhna|learn|learning|kitab|kitaab|book|padhai|parhai|school|course|class)$/, "book"],
  [/^(goal|goals|target|maqsad|khwab|dream|dreams|mission)$/, "target"],
  [/^(gaari|gari|car|safar|travel|trip|tour|flight)$/, "plane"],
  [/^(gift|tohfa|free|muft|offer|discount|bonus)$/, "gift"],
  [/^(sahi|theek|yes|haan|done|ready|tayyar|pakka)$/, "check"],
  [/^(log|logon|dost|doston|customer|customers|client|clients|team|bachay|bache|bachon)$/, "user"],
];
export const iconForWord = (word: string): WordIconName | undefined => {
  const key = normalizeToken(word);
  return WORD_ICONS.find(([re]) => re.test(key))?.[1];
};

/** The tilted ring the reel cards fly round: centred on the head, its front arc below the chin. */
/** Seconds of one whole round of the clock circle (owner's C5, "normal" speed); the speed never changes. */
export const CLOCK_ROUND_S = 2.4;
/** The shortest turn, in seconds at that speed (a quarter round). */
export const CLOCK_MIN_S = 0.6;
/** After turning the cards stay still on the circle: about a third of the part, between these (owner, 18 Dec 2026: they left before they stopped). */
export const CLOCK_HOLD_MIN_S = 0.6;
export const CLOCK_HOLD_S = 1.2;
/** When the last of the four starts its round (they go a breath apart). */
const CLOCK_LAST_START_S = 0.2 + 3 * 0.08;
/**
 * The shortest part that can show the clock circle: the last card's start, the shortest turn and the
 * shortest stay. A shorter part shows its pictures another way (the photos).
 */
export const REELS_MIN_S = Math.round((CLOCK_LAST_START_S + CLOCK_MIN_S + CLOCK_HOLD_MIN_S) * 100) / 100;
/**
 * Seconds a clock card turns, given the seconds left in the part after it starts and the part's length:
 * all of it but the stay, at most one whole round, at least the shortest turn. Pure.
 */
export function clockFly(left: number, partS: number): number {
  const hold = Math.min(CLOCK_HOLD_S, Math.max(CLOCK_HOLD_MIN_S, partS * 0.35));
  return Math.round(Math.min(CLOCK_ROUND_S, Math.max(CLOCK_MIN_S, left - hold)) * 100) / 100;
}

export function headRing(face: FaceFit, scale: number): { cx: number; cy: number; rx: number; ry: number; hw: number } {
  const head = headBox(face, scale);
  const faceS = face.size * scale;
  const cy = round((head.y0 + head.y1) / 2);
  return {
    cx: round((head.x0 + head.x1) / 2),
    cy,
    rx: round(clamp(1.25 * faceS, 330, 480)),
    // Front arc: a whole card (390 px tall, full size in front) passes under the chin, never the face;
    // the back arc goes behind the head and above the hair.
    ry: round(clamp(head.y1 - cy + 210, 200, 460)),
    // Half the head's width: the clock cards stop close beside it.
    hw: round((head.x1 - head.x0) / 2),
  };
}

/** At most two different icons a part, when their words are said, one on each side of the head. */
export function wordIcons(words: TimedWord[], ctx: { s: number; e: number; H: number; X: number; part: number }): StudioEl[] {
  const out: StudioEl[] = [];
  const used = new Set<WordIconName>();
  for (const w of words) {
    const icon = iconForWord(w.text);
    if (!icon || used.has(icon) || w.start_s > ctx.e - 0.6) continue;
    used.add(icon);
    const side = (ctx.part + out.length) % 2 === 0 ? -1 : 1;
    out.push({ kind: "icon", icon, at: round(Math.max(ctx.s + 0.1, w.start_s - 0.05)), until: round(ctx.e - 0.05), x: round(clamp(ctx.X + side * 345, 110, 970)), y: round(ctx.H + (out.length === 0 ? 300 : 560)) });
    if (out.length >= 2) break;
  }
  return out;
}

const cleanWord = (text: string) => text.replace(/^[^\p{L}\p{N}$@#]+|[^\p{L}\p{N}%!?]+$/gu, "");

/** Up to `n` short tags for a part: the names said, else its longer words (never the title again). */
export function tagsFor(part: Pick<StudioLayoutPart, "words" | "choice">, n: number): string[] {
  const skip = new Set((part.choice.big ?? "").split(/\s+/).map(normalizeToken));
  const out: string[] = [];
  const add = (text: string) => {
    const t = cleanWord(text).toUpperCase();
    if (t.length < 2 || t.length > 12 || skip.has(normalizeToken(t)) || out.includes(t) || out.length >= n) return;
    out.push(t);
  };
  for (const name of part.choice.names ?? []) add(name);
  const long = part.words.filter((w) => cleanWord(w.text).length >= 5 && !skip.has(normalizeToken(w.text))).sort((a, b) => cleanWord(b.text).length - cleanWord(a.text).length).slice(0, n);
  // In the order they are said.
  for (const w of [...long].sort((a, b) => a.start_s - b.start_s)) add(w.text);
  return out;
}

/** The word written under each photo: the names said, else the part's big word on the first one; never a filler word. */
export function photoWords(part: Pick<StudioLayoutPart, "words" | "choice">): string[] {
  const short = (t: string) => t.length >= 2 && t.length <= 14;
  const names = (part.choice.names ?? []).map(cleanWord).filter(short);
  const big = cleanWord((part.choice.big ?? "").trim());
  return names.length ? names.slice(0, 2) : short(big) ? [big] : tagsFor(part, 1);
}

/** A full screen clip is drawn last, over everything else of its part. */
export const fullOnTop = (els: StudioEl[]): StudioEl[] => [...els.filter((el) => el.kind !== "full"), ...els.filter((el) => el.kind === "full")];

/** Every moment something new starts in a part (an element, a card, a word flying in, a click...). */
export function eventTimes(els: StudioEl[]): number[] {
  const times: number[] = [];
  for (const el of els) {
    if (el.kind === "marks" || el.kind === "glow" || el.kind === "disc") continue;
    times.push(el.at);
    if ("items" in el && Array.isArray(el.items)) for (const it of el.items as { at?: number }[]) if (typeof it.at === "number") times.push(it.at);
    if (el.kind === "kinetic") times.push(...el.words.map((w) => w.at));
    if (el.kind === "label" && el.times) times.push(...el.times);
    if (el.kind === "pointer") times.push(...el.clicks);
    if (el.kind === "drag") times.push(el.pressAt, el.releaseAt);
    if (el.kind === "card" && el.tick !== undefined) times.push(el.tick);
    if (el.kind === "pin") times.push(el.textAt);
    if (el.kind === "follow") times.push(el.clickAt);
    if (el.kind === "helix" || el.kind === "full") times.push(el.out);
    if (el.kind === "chest") times.push(el.mainAt);
  }
  return times.sort((a, b) => a - b);
}

/**
 * Fills the quiet stretches of one part: while the time from one new thing to the next (or from the
 * part's start, or to its end) is longer than MAX_QUIET_S, a small piece pops in the middle of it.
 * The pieces take turns (a button, a burst of pixels, a few marks) and sit beside the head, never on it.
 */
export function fillQuiet(els: StudioEl[], ctx: { s: number; e: number; H: number; X: number; part: number; seed: string }): { added: number; longest: number; events: number } {
  let added = 0;
  const icons = ["heart", "plus", "check", "play"] as const;
  for (let guard = 0; guard < 12; guard++) {
    const times = [ctx.s, ...eventTimes(els).filter((t) => t > ctx.s && t < ctx.e), ctx.e];
    let gapAt = -1;
    let gap = 0;
    for (let i = 1; i < times.length; i++) {
      const d = times[i]! - times[i - 1]!;
      if (d > gap) {
        gap = d;
        gapAt = times[i - 1]!;
      }
    }
    if (gap <= MAX_QUIET_S) break;
    const at = round(gapAt + gap / 2);
    const side = (ctx.part + added) % 2 === 0 ? 1 : -1;
    const x = round(clamp(ctx.X + side * 360, 150, 930));
    const turn = (ctx.part + added) % 3;
    if (turn === 0) els.push({ kind: "button", at, icon: icons[(ctx.part + added) % icons.length]!, x, y: ctx.H + 430, red: added % 2 === 0 });
    else if (turn === 1) els.push({ kind: "pixels", at, x, y: ctx.H + 300, spread: 220, count: 9, seed: `${ctx.seed}-q${ctx.part}-${added}` });
    else els.push({ kind: "button", at, icon: icons[(ctx.part + added + 2) % icons.length]!, x, y: ctx.H + 180, red: true });
    added++;
  }
  const times = [ctx.s, ...eventTimes(els).filter((t) => t > ctx.s && t < ctx.e), ctx.e];
  const longest = times.slice(1).reduce((m, t, i) => Math.max(m, t - times[i]!), 0);
  return { added, longest, events: times.length - 2 };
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
export function cardBoxes(els: StudioEl[]): { box: Box; move: (dy: number) => void; group?: object; fixed?: boolean }[] {
  const out: { box: Box; move: (dy: number) => void; group?: object; fixed?: boolean }[] = [];
  for (const el of els) {
    if (el.kind === "card") {
      const w = el.w ?? 260;
      // With typed text the field under the card belongs to it too.
      out.push({ box: el.text ? around(el.x, el.y + 45, w * 1.2, w * 0.88 + 110) : around(el.x, el.y, w * 1.05, w * 0.88), move: (dy) => (el.y = round(el.y + dy)) });
    } else if (el.kind === "button" || el.kind === "icon") {
      out.push({ box: around(el.x, el.y, 120, 120), move: (dy) => (el.y = round(el.y + dy)) });
    } else if (el.kind === "mobile") {
      out.push({ box: around(el.x, el.y, el.w, el.h), move: (dy) => (el.y = round(el.y + dy)) });
    } else if (el.kind === "wall" || el.kind === "photos" || el.kind === "polaroid") {
      for (const it of el.items) out.push({ box: around(it.x, it.y, it.w * 1.04, it.h * 1.04), move: (dy) => (it.y = round(it.y + dy)), group: el });
    } else if (el.kind === "names") {
      for (const it of el.items) out.push({ box: around(it.x, it.y, 330, 400), move: (dy) => (it.y = round(it.y + dy)), group: el });
    } else if (el.kind === "reels") {
      // On the clock circle the cards stop round the head and stay there (the owner's rule): the
      // others make room for them, they never move off the circle.
      const k = el.orbit ? CLOCK_CARD_SCALE : 1;
      for (const it of el.items) out.push({ box: around(it.x, it.y, el.w * 1.08 * k, el.h * 1.04 * k), move: (dy) => (it.y = round(it.y + dy)), group: el, ...(el.orbit ? { fixed: true } : {}) });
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
/**
 * How wide each big-word font is next to Archivo Black (the WIDE_EM table), measured 18 Dec 2026
 * with FFmpeg drawtext + bbox on every capital letter of assets/fonts/*.ttf: Anton is far narrower,
 * so an Anton word sitting behind the head was mostly hidden although the Archivo sum said it showed.
 */
export const FONT_WIDTH: Record<FontLook, number> = { archivo: 1, anton: 0.617, barlow: 0.783 };

/** Where a big word really is on screen, in its drawn font (capitals: about 0.75 em tall). */
export function bigWordBox(el: Extract<StudioEl, { kind: "big" }>, font: FontLook): Box {
  const ratio = el.tone === "deep" ? FONT_WIDTH.barlow : FONT_WIDTH[font];
  return around(el.x ?? 540, el.y, Math.min(1040, wideWordEm(el.text) * el.size * ratio), el.size * 0.75);
}

/** How much of a box the head hides (0 to 1). */
export function hiddenByHead(box: Box, head: Box): number {
  const w = Math.max(0, Math.min(box.x1, head.x1) - Math.max(box.x0, head.x0));
  const h = Math.max(0, Math.min(box.y1, head.y1) - Math.max(box.y0, head.y0));
  const area = (box.x1 - box.x0) * (box.y1 - box.y0);
  return area > 0 ? (w * h) / area : 0;
}
/** A big word behind the head must still be read: at most this much of it hidden. */
export const MAX_HIDDEN_WORD = 0.3;
/** The head with its hair: the face box is about 10% narrower than the hair on each side. */
export function hairBox(head: Box): Box {
  const pad = (head.x1 - head.x0) * 0.1;
  return { ...head, x0: head.x0 - pad, x1: head.x1 + pad };
}

/** Returns how many big words it moved out from behind the speaker. */
function tidy(els: StudioEl[], head: Box, cutout: boolean, font: FontLook = "archivo", hiddenOf: (box: Box) => number = (box) => hiddenByHead(box, hairBox(head))): number {
  let moved = 0;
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
  // A big word behind a close, high head is mostly covered (18 Dec 2026: SEHAT, MOBILE): it goes
  // above the head instead, smaller if it must, when there is room; else it stays behind.
  for (const el of els) {
    if (el.kind !== "big" || !el.behind) continue;
    if (hiddenOf(bigWordBox(el, font)) <= MAX_HIDDEN_WORD) continue;
    const widest = Math.floor(1000 / Math.max(0.1, wideWordEm(el.text) * (el.tone === "deep" ? FONT_WIDTH.barlow : FONT_WIDTH[font])));
    // 1. Above the head, smaller if it must; a thin line already there moves up over it.
    const lines = els.filter((o): o is Extract<StudioEl, { kind: "label" }> => o.kind === "label" && !o.behind);
    const lineRoom = (y0: number) => lines.every((l) => { const b = textBox(l); return !b || b.y1 <= y0 - GAP || b.y0 - (b.y1 - (y0 - GAP)) >= 60; });
    const room = head.y0 - GAP - 110;
    const above = Math.floor(Math.min(el.size, room / 0.95, widest));
    if (above >= 90) {
      const y = round(head.y0 - GAP - above * 0.475);
      const box = around(el.x ?? 540, y, 10, above * 0.95);
      if (lineRoom(box.y0)) {
        for (const l of lines) {
          const b = textBox(l);
          if (b && touches({ ...b, x0: 0, x1: 1080 }, { ...box, x0: 0, x1: 1080 }, GAP)) moveText(l, box.y0 - GAP - b.y1);
        }
        el.behind = false;
        el.size = above;
        el.y = y;
        moved++;
        continue;
      }
    }
    // 2. No room above (a head near the top of the frame): in front, across the chest, under the chin.
    const chest = Math.floor(Math.min(el.size, widest, 260));
    // Under the thin line when that already moved to the chest (23 Dec 2026: PANI stood on its own line).
    const lineEnd = Math.max(head.y1, ...lines.map((l) => textBox(l)).filter((b): b is Box => b !== null && b.y1 > head.y1 && b.y0 < head.y1 + 2 * GAP + chest).map((b) => b.y1));
    const y = round(lineEnd + GAP + chest * 0.475);
    if (chest >= 90 && y + chest * 0.475 <= 1700) {
      el.behind = false;
      el.size = chest;
      el.y = y;
      moved++;
    }
  }
  const face: Box = { x0: head.x0 + 20, x1: head.x1 - 20, y0: head.y0 + (head.y1 - head.y0) * 0.3, y1: head.y1 };
  // A word behind the head still shows above it: a card in front must not cover it either.
  const words = els.map(textBox).filter((b): b is Box => b !== null);
  const placed: Box[] = [face, ...words];
  // The cards of one block (a wall, the reel cards, two photos) move TOGETHER (owner, 18 Dec 2026:
  // "koi card alag na lage"): when one of them touches something placed before, the whole group moves,
  // so a card is never left on its own away from the others.
  const all = cardBoxes(els);
  const groups: (typeof all)[] = [];
  for (const card of all) {
    const same = card.group ? groups.find((g) => g[0]!.group === card.group) : undefined;
    if (same) same.push(card);
    else groups.push([card]);
  }
  // The clock circle's cards are placed first: they stay round the head, everything else makes room.
  groups.sort((a, b) => Number(!!b[0]!.fixed) - Number(!!a[0]!.fixed));
  for (const group of groups) {
    // The nearest shift (up or down, as one group) that touches nothing placed and stays in the frame;
    // when there is none, the in-frame shift that touches the fewest.
    const top = Math.min(...group.map((c) => c.box.y0));
    const bottom = Math.max(...group.map((c) => c.box.y1));
    const shifted = (dy: number) => group.map((c) => ({ ...c.box, y0: c.box.y0 + dy, y1: c.box.y1 + dy }));
    const clashes = (dy: number) => shifted(dy).reduce((n, box) => n + placed.filter((b) => touches(box, b, GAP)).length, 0);
    if (!group[0]!.fixed && clashes(0) > 0) {
      const candidates = new Set<number>([0]);
      for (const c of group)
        for (const b of placed) {
          candidates.add(b.y1 + GAP - c.box.y0);
          candidates.add(b.y0 - GAP - c.box.y1);
        }
      const inFrame = [...candidates].filter((dy) => top + dy >= 60 && bottom + dy <= 1880).sort((a, b) => Math.abs(a) - Math.abs(b));
      const best = inFrame.find((dy) => clashes(dy) === 0) ?? inFrame.reduce((a, b) => (clashes(b) < clashes(a) ? b : a), 0);
      if (best !== 0)
        for (const card of group) {
          card.move(best);
          card.box = { ...card.box, y0: card.box.y0 + best, y1: card.box.y1 + best };
        }
    }
    placed.push(...group.map((c) => c.box));
  }
  return moved;
}

/**
 * QA box "Words on screen" (owner, 18 Dec 2026): the team fixes a part's big word by hand, without AI
 * or HeyGen. place: auto (as the system put it), behind / in front of the speaker, above the head, on
 * the chest; size: times bigger or smaller; dx / dy: pixels moved; hide: the word (and its mouse,
 * loop and underline) is not drawn.
 */

const BIG_KINDS = new Set<StudioEl["kind"]>(["big", "retro", "stack"]);

/** Applies one part's fix to its big word. Pure: returns the part's elements. */
/**
 * Where a part's big word ended up, in the QA box's words: behind the speaker, above the head, on the
 * chest, or in front of the head. Null when the part has no big word.
 */
export function placeOfWord(els: StudioEl[], head: Box): PlacedWord["place"] | null {
  const el = els.find((x) => BIG_KINDS.has(x.kind));
  if (!el || !("y" in el)) return null;
  if (el.kind === "big" && el.behind) return "behind";
  const half = ("size" in el && typeof el.size === "number" ? el.size : 200) * 0.42;
  if (el.y + half <= head.y0 + 20) return "above";
  if (el.y - half >= head.y1 - 20) return "chest";
  return "front";
}

export function applyWordFix(els: StudioEl[], fix: WordFix, head: Box): StudioEl[] {
  const bigs = els.filter((el) => BIG_KINDS.has(el.kind));
  if (!bigs.length) return els;
  if (fix.hide) {
    const ys = bigs.map((el) => ("y" in el ? el.y : 0));
    // The word goes with the things drawn for it: the mouse that writes it, its loop and its underline.
    return els.filter((el) => !BIG_KINDS.has(el.kind) && el.kind !== "drag" && !(el.kind === "loop" && ys.some((y) => Math.abs(el.y - y) < 60)));
  }
  for (const el of bigs) {
    if (el.kind !== "big" && el.kind !== "retro" && el.kind !== "stack") continue;
    const before = { x: el.x ?? 540, y: el.y };
    // The same rule as the QA box's live preview (lib/word-fix.ts fixedWord).
    const after = fixedWord({ kind: el.kind, x: before.x, y: el.y, size: el.size, behind: el.kind === "big" ? el.behind === true : false }, fix, head);
    el.size = after.size;
    el.y = after.y;
    if (after.x !== before.x || el.x !== undefined) el.x = after.x;
    if (el.kind === "big" && (fix.place === "behind" || fix.place === "front" || fix.place === "above" || fix.place === "chest")) el.behind = after.behind;
    // What is drawn for the word moves with it: its loop / underline and the mouse that writes it.
    const mx = (el.x ?? 540) - before.x;
    const my = el.y - before.y;
    for (const o of els) {
      if (o.kind === "loop" && Math.abs(o.y - before.y) < 60) {
        o.x = Math.round(o.x + mx);
        o.y = Math.round(o.y + my);
      } else if (o.kind === "drag" && el.kind === "retro") {
        o.path = o.path.map(([x, y]) => [Math.round(x + mx), Math.round(y + my)] as [number, number]);
        o.x1 = Math.round(o.x1 + mx);
      }
    }
  }
  return els;
}

/** Part words: the caption words whose start falls inside [start, end). */
export function wordsIn(words: TimedWord[], start: number, end: number): TimedWord[] {
  return words.filter((w) => w.start_s >= start - 0.05 && w.start_s < end);
}

export { W as STUDIO_W };
