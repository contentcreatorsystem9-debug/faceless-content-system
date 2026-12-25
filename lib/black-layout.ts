import type { TimedWord } from "@/lib/broll";
import { headInPart, lowerMask, maskCoverage, masksIn } from "@/lib/person-mask";
import type { CardShow, PlacedCards } from "@/lib/card-fix";
import { behindTheHead, type PlacedWord, type WordFix } from "@/lib/word-fix";
import { CLASSIC_LOOKS, tempoOf } from "@/lib/studio-looks";
import {
  applyWordFix,
  bigWordBox,
  eventTimes,
  fit,
  fullOnTop,
  FONT_WIDTH,
  hairBox,
  headBox,
  hiddenByHead,
  layoutStudio,
  MAX_HIDDEN_WORD,
  photoWords,
  placeOfWord,
  tagsFor,
  type Box,
  type StudioLayout,
  type StudioLayoutPart,
} from "@/lib/studio-layout";
import { normalizeToken } from "@/lib/captions";
import { crispFirst, fullWindow, isPictureStyle, pictureShow, speakDuring, type PictureStyle } from "@/lib/picture-shows";
import { saysPhone } from "@/lib/studio-director";
import { FACE_REF, type FaceFit } from "@/lib/templates";
import type { StudioBeat, StudioEl, StudioReelProps } from "@/remotion/studio/StudioReel";

// Black Studio layout (owner, 22 Dec 2026: "black aur light lime mein, bilkul is reel jaisa"). The same
// inputs and outputs as Studio Pop's layout (lib/studio-layout.ts), another way of placing things,
// measured frame by frame on the owner's red reference reel. The speaker stands cut out on black and
// is moved and resized so there is always room for what the part shows:
//   behind = one picture: a framed black and white card BEHIND the head, an oblique title above it
//   stairs = 2 or 3 pictures: cards coming down like stairs above the head, each over the one before
//   column = 2 or 3 clips: a line swings down one side and leaves three cards along it, words on top
//   name   = no picture: a small line and a glowing word right behind the head
//   legs   = no picture: an oblique title above the head, a second line across the body
//   stack  = no picture (and the closing ask): small line, big word, line under it, above the head
//   mobile / polaroid / full = lib/picture-shows.ts, words above the head as in stack
// Every place is worked out from the MEASURED head of that part, so it holds for any speaker, near or
// far, sitting or standing. Cards never cover the face; a word the head would hide moves above it.

export type BlackScene = "behind" | "stairs" | "column" | "name" | "legs" | "stack" | PictureStyle;
type LayoutInput = Parameters<typeof layoutStudio>[0] & {
  /** Media labels that are photos (clips play in the side column, photos go on the stairs). */
  stills?: string[];
  /** How much lower the cut-out speaker is drawn (px, lib/person-mask.ts bodyDrop). */
  drop?: number;
};

const W = 1080;
const H_FRAME = 1920;
/** Where the top of the head should be for each scene (px from the top, measured on the reference). */
export const HEAD_AT: Record<BlackScene, number> = { behind: 790, stairs: 790, column: 600, name: 640, legs: 570, stack: 600, mobile: 600, polaroid: 600, full: 600 };
/** How small or large the cut-out speaker may be drawn. */
export const SPEAKER_SCALE = { min: 0.56, max: 1.12 } as const;
/** The speaker steps this far away from the side column. */
const COLUMN_STEP = 70;
/** ...and this far from a phone or the Polaroid photos, so they can be large. */
const PICTURE_STEP = 100;
/** Room kept free between a big word and the frame's side (px). */
const WORD_EDGE = 40;
/** The lowest a side card may reach: the captions are written under it. */
const COLUMN_FLOOR = 1590;
/** Longest stretch with nothing new on screen before a few squares flash. */
const QUIET_S = 1.2;

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clean = (text: string) => text.replace(/^[^\p{L}\p{N}$@#]+|[^\p{L}\p{N}%!?]+$/gu, "");

/** The words of a part around its big word: up to 4 said before it, up to 4 after it. */
export function wordsAround(words: TimedWord[], big: string): { lead: TimedWord[]; main: TimedWord | null; tail: TimedWord[] } {
  const want = big.split(/\s+/).map(normalizeToken).filter(Boolean);
  const have = words.map((w) => normalizeToken(w.text));
  let at = -1;
  if (want.length) for (let i = 0; i + want.length <= have.length && at < 0; i++) if (want.every((w, j) => have[i + j] === w)) at = i;
  if (at < 0) return { lead: [], main: null, tail: [] };
  return { lead: words.slice(Math.max(0, at - 4), at), main: words[at]!, tail: words.slice(at + want.length, at + want.length + 4) };
}

/** A long part writes its next words too: every phrase is about this long, with its own big word. */
const PHRASE = { words: 8, max_s: 3.2, min_s: 1.1, /** Every big word stays at least this long. */ hold_s: 0.9 } as const;

/** Words that only join a sentence together: big only when a phrase has nothing better. */
const JOINING = new Set(
  "unhon unhone unho hamare humare hamara humara tumhare aapke aapka apne apna apni hain nahi nahin karna karne karein karte karta kiya kyun kyunke kyunki lekin magar phir sirf bohot bahut wala wali wale walon jaise kaise agar sakte sakta sakti raha rahe rahi gaya gaye gayi liye saath sath chahte chahiye hota hoti hote tha the thi mein main jab tab kuch their there that with this these those have about because when which from your will would could should".split(" "),
);

/**
 * The words after `from` in phrases of one big word with a few before and after it, so a long part
 * keeps getting a new word (owner: something new every couple of seconds). A phrase ends at a pause
 * when there is one; words too few for a phrase of their own are left to the captions. Pure.
 */
export function phrasesOf(words: TimedWord[], from: number, end: number): { lead: TimedWord[]; main: TimedWord; tail: TimedWord[]; start_s: number; until_s: number }[] {
  const rest = words.filter((w) => w.start_s >= from - 0.01);
  const out: ReturnType<typeof phrasesOf> = [];
  let i = 0;
  while (i < rest.length) {
    let n = 1;
    while (i + n < rest.length && n < PHRASE.words && rest[i + n]!.end_s - rest[i]!.start_s <= PHRASE.max_s) {
      const pause = /[.!?,]$/.test(rest[i + n - 1]!.text) || rest[i + n]!.start_s - rest[i + n - 1]!.end_s > 0.35;
      if (n >= 3 && pause) break;
      n++;
    }
    const chunk = rest.slice(i, i + n);
    i += n;
    const until = i < rest.length ? rest[i]!.start_s : end;
    // The longest word that still has time to be read.
    const main = chunk
      .map((w, k) => ({ w, k, long: clean(w.text).length, joins: JOINING.has(normalizeToken(w.text)) }))
      .filter((c) => c.long >= 3 && until - c.w.start_s >= PHRASE.hold_s)
      .sort((a, b) => Number(a.joins) - Number(b.joins) || b.long - a.long || a.k - b.k)[0];
    if (!main || chunk.length < 2 || until - chunk[0]!.start_s < PHRASE.min_s) continue;
    out.push({ lead: chunk.slice(0, main.k), main: main.w, tail: chunk.slice(main.k + 1), start_s: chunk[0]!.start_s, until_s: until });
  }
  return out;
}

/** When the part writes its own words (no captions then). One lone word in between is not worth a caption. Pure. */
export function writtenStretches(words: TimedWord[], shown: TimedWord[], s: number, e: number): [number, number][] {
  const out: [number, number][] = [];
  let missing: TimedWord[] = [];
  // The captions come back with the first word they have to say, not with the page just written big.
  const resume = () => {
    if (out.length && missing.length) out.at(-1)![1] = round(Math.max(out.at(-1)![1], missing[0]!.start_s - 0.02));
  };
  for (const word of words) {
    if (!shown.includes(word)) {
      missing.push(word);
      continue;
    }
    if (out.length && missing.length <= 1) out.at(-1)![1] = round(word.end_s + 0.05);
    else {
      resume();
      out.push([missing.length > 1 ? round(word.start_s - 0.05) : s, round(word.end_s + 0.05)]);
    }
    missing = [];
  }
  if (out.length && missing.length <= 1) out.at(-1)![1] = e;
  else resume();
  return out;
}

/** Which scene each part gets. Pictures first; the word scenes take turns, never the same twice running. */
export function blackScenes(
  parts: StudioLayoutPart[],
  options: { cutout: boolean; stills?: string[]; crisp?: string[]; shows?: { part: number; show: CardShow }[] },
): BlackScene[] {
  const out: BlackScene[] = [];
  let pictureTurn = 0;
  let wordTurn = 0;
  parts.forEach((part, i) => {
    const dur = part.end_s - part.start_s;
    const pics = part.media.length;
    const asked = options.shows?.find((f) => f.part === part.n)?.show;
    const before = out.at(-1);
    const wordScene = (): BlackScene => {
      const around = wordsAround(part.words, part.choice.big ?? "");
      const last = i === parts.length - 1 && part.role === "cta";
      if (last) return "stack";
      if (i === 0) return "name";
      const can: Record<"name" | "legs" | "stack", boolean> = {
        name: true,
        legs: dur >= 1.6 && around.tail.some((w) => clean(w.text).length >= 4),
        stack: around.lead.length > 0 && around.tail.length > 0,
      };
      const order = (["legs", "stack", "name"] as const).map((_, k, all) => all[(k + wordTurn) % 3]!);
      const pick = order.find((s) => can[s] && s !== before) ?? "name";
      wordTurn++;
      return pick;
    };
    // The hook and the closing ask are always words (as in the reference).
    if (pics === 0 || asked === "none" || (i === 0 && !asked) || part.choice.block === "follow") return void out.push(wordScene());
    if (asked === "column" || asked === "stairs" || asked === "behind") {
      const fits = asked === "behind" ? options.cutout : pics >= 2;
      if (fits) return void out.push(asked);
    }
    if (isPictureStyle(asked)) return void out.push(asked);
    // Without the cut-out nothing can stand behind the head or above a full-frame face.
    if (!options.cutout) return void out.push("column");
    if (pics === 1) return void out.push("behind");
    const clips = part.media.filter((m) => !options.stills?.includes(m)).length;
    // Photos go on the stairs; clips take turns between the stairs and the side column.
    const next: BlackScene = clips < 2 ? "stairs" : pictureTurn++ % 2 === 0 ? "stairs" : "column";
    out.push(next === before ? (next === "stairs" ? "column" : "stairs") : next);
  });
  return withPictureStyles(out, parts, options);
}

/** A video with this many picture parts also gets one Polaroid part and one full screen clip. */
const STYLES_FROM_PARTS = 4;
/** The shortest part a full screen clip comes in by itself: the speaker is still seen for most of it. */
const FULL_PART_S = 2.6;

/**
 * The system's own use of the three newer styles, sparing: the phone where the line talks about a
 * phone or an app (never twice running), and in a video with many picture parts one Polaroid part (a
 * still photo first) and one full screen clip (the longest part whose clip is big enough). The team's choices stay.
 */
function withPictureStyles(scenes: BlackScene[], parts: StudioLayoutPart[], options: Parameters<typeof blackScenes>[1]): BlackScene[] {
  const out = [...scenes];
  const isPicture = (scene: BlackScene) => scene === "behind" || scene === "stairs" || scene === "column";
  const isStill = (src: string) => options.stills?.includes(src) === true;
  const open = parts
    .map((part, i) => ({ part, i, dur: part.end_s - part.start_s }))
    .filter(({ part, i }) => isPicture(scenes[i]!) && (!part.speaker || part.speaker.present) && !(options.shows ?? []).some((f) => f.part === part.n && f.show !== "auto"));
  for (const { part, i } of open) if (saysPhone(part.words.map((w) => w.text).join(" ")) && out[i - 1] !== "mobile") out[i] = "mobile";
  if (scenes.filter(isPicture).length < STYLES_FROM_PARTS) return out;
  const left = () => open.filter(({ i }) => isPicture(out[i]!));
  const full = left().filter(({ part, dur }) => dur >= FULL_PART_S && part.media.some((m) => options.crisp?.includes(m))).sort((a, b) => b.dur - a.dur)[0];
  if (full) out[full.i] = "full";
  const photo = left().sort((a, b) => Number(b.part.media.some(isStill)) - Number(a.part.media.some(isStill)) || Number(out[b.i - 1] !== "full") - Number(out[a.i - 1] !== "full") || b.dur - a.dur)[0];
  if (photo) out[photo.i] = "polaroid";
  return out;
}

/** Room kept free at the frame's side for a card's frame and tilt (px). */
const CARD_EDGE = 34;

/** The stairs, worked out from the head: the last card stands beside it, never on it. */
export function stairSpots(head: Box, count: number, flip = false): { x: number; y: number; w: number; h: number; tilt: number }[] {
  const n = clamp(count, 1, 3);
  const H = head.y0;
  // The whole flight needs 660 px above the head; with less room every card gets smaller.
  const k = clamp((H - 110) / 660, 0.55, 1);
  const w = 372 * k;
  const h = 470 * k;
  // The flight is worked out for the right side; the other way round everything is mirrored, the head too.
  const [hx0, hx1] = flip ? [W - head.x1, W - head.x0] : [head.x0, head.x1];
  const steps = n === 3 ? [[0.28, 390], [0.52, 307], [0.745, 125]] : n === 2 ? [[0.33, 370], [0.645, 250]] : [[0.5, 330]];
  return steps.map(([fx, up], i) => {
    let x = fx! * W;
    let y = H - up! * k;
    let size = 1;
    // A card that reaches down to the head stands beside it, a little smaller when the room is narrow
    // (a card is never cut by the frame); with hardly any room, above the head.
    if (y + h / 2 > H - 6 && x - w / 2 < hx1 + 12 && x + w / 2 > hx0 - 12) {
      const room = W - CARD_EDGE - (hx1 + 14);
      if (room >= w * 0.62) {
        size = Math.min(1, room / w);
        x = hx1 + 14 + (w * size) / 2;
      } else y = H - 14 - h / 2;
    }
    y = Math.max(h / 2 + 70, y);
    return { x: round(flip ? W - x : x), y: round(y), w: round(w * size), h: round(h * size), tilt: (flip ? -1 : 1) * (n === 3 && i === 0 ? 6 : 5) };
  });
}

/** The side column: three cards down one side, bigger towards the bottom, clear of the face. */
export function columnSpots(head: Box, count: number, right = false): { x: number; y: number; w: number; h: number; tilt: number }[] {
  const n = clamp(count, 1, 3);
  const all = [
    { x: 216, dy: 249, w: 185, h: 245, tilt: 8 },
    { x: 205, dy: 509, w: 225, h: 325, tilt: 6 },
    { x: 262, dy: 854, w: 330, h: 520, tilt: 0 },
  ].slice(3 - n);
  // The last card ends above the captions: the column moves up a little, the rest comes off that card.
  const over = Math.max(0, head.y0 + 854 + 260 - COLUMN_FLOOR);
  const lift = Math.min(50, over);
  return all.map((c, i) => {
    let x = c.x;
    const cut = i === n - 1 ? over - lift : 0;
    let h = Math.max(200, c.h - cut);
    let y = head.y0 + c.dy - lift - (c.h - h) / 2;
    // A card that only just reaches up to the chin gets a little shorter instead of moving out.
    const chin = head.y1 + 8 - (y - h / 2);
    if (chin > 0 && chin <= h * 0.35 && y - h / 2 > head.y0 + 200) {
      h -= chin;
      y += chin / 2;
    }
    // Beside the face, never on it: the card moves outwards when a close speaker needs the room.
    const inner = (right ? W - head.x1 : head.x0) - 12;
    if (y - h / 2 < head.y1 && x + c.w / 2 > inner) x = Math.max(c.w * 0.3, inner - c.w / 2);
    return { x: round(right ? W - x : x), y: round(y), w: c.w, h: round(h), tilt: right ? -c.tilt : c.tilt };
  });
}

/**
 * The team's hand fix of a part's big word ("Words on screen": behind the person, in front, above the
 * head, on the chest, moved, bigger or smaller). The small lines said with each big word go with it;
 * a word put BEHIND the person comes down behind the head like the opening one, and the line under it
 * moves to the chest, never onto the face. Pure.
 */
export function fixWords(els: StudioEl[], fix: WordFix, head: Box): StudioEl[] {
  type Big = Extract<StudioEl, { kind: "big" }>;
  type Line = Extract<StudioEl, { kind: "label" }>;
  const bigs = els.filter((el): el is Big => el.kind === "big");
  const lines = els.filter((el): el is Line => el.kind === "label" && (el.style === "arc" || el.style === "under"));
  const before = bigs.map((el) => ({ el, x: el.x ?? 540, y: el.y, size: el.size }));
  // Behind the person means behind the HEAD here: from its place above the head the word comes down.
  if (fix.place === "behind") for (const el of bigs) if (!el.behind) el.y = behindTheHead(el.y, el.size, head);
  const out = applyWordFix(els, fix, head);
  if (fix.hide) return out;
  for (const line of lines) {
    // Its own big word: the one on screen while the line is.
    const own = before.find((b) => (line.until ?? Infinity) > b.el.at && line.at < (b.el.out ?? Infinity) + 0.3);
    if (!own) continue;
    const { el } = own;
    line.x = round(line.x + (el.x ?? 540) - own.x);
    const size = line.size ?? 56;
    if (line.style === "arc") line.y = round(Math.max(90, el.y - el.size * 0.42 - (own.y - own.size * 0.42 - line.y)));
    else {
      const under = el.y + el.size * 0.42 + size * 0.75;
      const onFace = under + size * 0.6 > head.y0 && under - size * 0.6 < head.y1;
      line.y = round(Math.min(1700, onFace ? head.y1 + size * 1.4 : under));
    }
  }
  return out;
}

/** How far the camera stands back at a cut (of the part's own size) before it comes in again. */
const PULL_BACK = 0.88;

/** The ribbon is the look's own cut: a video with three or more cuts always has one, in the place of a cut that comes twice. Pure. */
export function withRibbon<C extends { kind: string }>(cuts: C[]): C[] {
  if (cuts.length < 3 || cuts.some((c) => c.kind === "ribbon")) return cuts;
  const twice = cuts.findIndex((c, i) => cuts.slice(0, i).some((b) => b.kind === c.kind));
  return twice < 0 ? cuts : cuts.map((c, i) => (i === twice ? { ...c, kind: "ribbon" } : c));
}

/** The timed blocks, cuts and speaker sizes of a Black Studio video (same shape as layoutStudio's). */
export function layoutBlack(given: LayoutInput): StudioLayout {
  // The whole speaker stands lower: the face and the cut-out's shape move with them.
  const drop = given.drop ?? 0;
  const lower = (face: FaceFit | null) => (face ? { ...face, y: face.y + drop } : face);
  const input: LayoutInput = drop
    ? {
        ...given,
        face: lower(given.face ?? FACE_REF),
        parts: given.parts.map((p) => (p.speaker ? { ...p, speaker: { ...p.speaker, face: lower(p.speaker.face) } } : p)),
        ...(given.masks ? { masks: given.masks.map((m) => lowerMask(m, drop)) } : {}),
      }
    : given;
  const videoFace = input.face ?? FACE_REF;
  const scenes = blackScenes(input.parts, { cutout: input.cutout, stills: input.stills, crisp: input.crisp, shows: input.cardShows });
  const beats: StudioBeat[] = [];
  const shots: StudioLayout["shots"] = [];
  const zooms: StudioLayout["zooms"] = [];
  const quiet: [number, number][] = [];
  const asIs: [number, number][] = [];
  const cuts: NonNullable<StudioLayout["cuts"]> = [];
  const blurs: number[] = [];
  const wordPlaces: PlacedWord[] = [];
  const cardPlaces: PlacedCards[] = [];
  const wordSpots: StudioLayout["word_spots"] = [];
  let longest = 0;
  let events = 0;
  let filled = 0;
  let measured = 0;
  let moved = 0;
  let columns = 0;
  let stairs = 0;

  input.parts.forEach((part, index) => {
    const s = round(part.start_s);
    const e = round(Math.max(part.end_s, part.start_s + 0.4));
    const dur = e - s;
    const scene = scenes[index]!;
    const here = !part.speaker || part.speaker.present;
    // How the part before leaves: two streaks of light clear the cards, a falling line sends the letters away, a
    // ribbon runs up the body; a part that plays the upload as it is only gets the soft blur.
    if (index > 0) {
      blurs.push(s);
      const prev = scenes[index - 1]!;
      const prevHere = !input.parts[index - 1]!.speaker || input.parts[index - 1]!.speaker!.present;
      if (here && prevHere) cuts.push({ at: s, kind: prev === "stairs" ? "streaks" : scene === "stairs" || prev === "legs" ? "beam" : "ribbon" });
    }
    if (!here) {
      shots.push({ start: s, scale: 1 });
      asIs.push([s, e]);
      quiet.push([s, e]);
      beats.push({ start: s, end: e, els: [] });
      return;
    }

    const face = part.speaker?.face ?? videoFace;
    const seen = input.cutout && input.masks?.length ? masksIn(input.masks, s, e) : [];
    /** The head at a speaker size: where the cut-out really is, else the estimate from the face. */
    const headAt = (scale: number): Box => {
      const guess = headBox(face, scale);
      const real = seen.length ? headInPart(seen, scale, face.size) : null;
      return real ? { x0: Math.min(guess.x0, real.x0), x1: Math.max(guess.x1, real.x1), y0: real.y0, y1: Math.max(real.y1, Math.min(guess.y1, real.y1 + 80)) } : guess;
    };
    if (seen.length) measured++;
    const full = headAt(1);
    const scale = input.cutout ? round(clamp((H_FRAME - HEAD_AT[scene]) / Math.max(1, H_FRAME - full.y0), SPEAKER_SCALE.min, SPEAKER_SCALE.max)) : 1;
    const still = headAt(scale);
    const rightSide = scene === "column" && columns++ % 2 === 1;
    // The speaker stands in the middle, or a step away from the side column.
    const pictureSide: -1 | 1 = part.n % 2 ? -1 : 1;
    const step = scene === "column" ? (rightSide ? -COLUMN_STEP : COLUMN_STEP) : scene === "mobile" || scene === "polaroid" ? -pictureSide * PICTURE_STEP : 0;
    const shift = input.cutout ? Math.round(clamp(W / 2 - (still.x0 + still.x1) / 2, -140, 140) + step) : 0;
    const head: Box = { x0: still.x0 + shift, x1: still.x1 + shift, y0: still.y0, y1: still.y1 };
    const H = head.y0;
    const X = round((head.x0 + head.x1) / 2);
    const hidden = (box: Box) => Math.max(hiddenByHead(box, hairBox(head)), ...seen.map((m) => maskCoverage({ ...box, x0: box.x0 - shift, x1: box.x1 - shift }, m, scale)));
    // The video opens with the speaker coming closer.
    if (index === 0 && input.cutout) shots.push({ start: s, scale: round(scale * 0.62), x: shift });
    // Every other cut pulls the camera back a little and it comes in again.
    if (index > 0 && input.cutout) shots.push({ start: s, scale: round(scale * PULL_BACK), x: shift });
    shots.push({ start: input.cutout ? round(s + 0.02) : s, scale, x: shift });

    const at = (offset: number) => round(clamp(s + offset, s, e - 0.3));
    const text = (part.choice.big ?? "").trim();
    const { lead, main, tail } = wordsAround(part.words, text);
    const bigAt = round(clamp(main?.start_s ?? s + Math.min(0.5, dur * 0.25), s, Math.max(s, e - 0.6)));
    // A long part goes on writing after its first words (the scenes with words over the head).
    const writes = scene === "column" || scene === "stack" || scene === "name" || scene === "mobile" || scene === "polaroid";
    const firstEnd = (scene === "name" ? main : (tail.at(-1) ?? main))?.end_s ?? e;
    const more = writes && main && part.choice.block !== "follow" ? phrasesOf(part.words, Math.max(firstEnd - 0.02, bigAt + PHRASE.hold_s), e) : [];
    const out = round(Math.max(bigAt + 0.4, (more[0]?.start_s ?? e) - 0.26));
    const line = (words: TimedWord[]) => ({ text: words.map((w) => clean(w.text)).filter(Boolean).join(" "), times: words.filter((w) => clean(w.text)).map((w) => round(w.start_s)) });
    const small = (words: TimedWord[], y: number, size: number, style: "arc" | "under", x = X, until = more[0]?.start_s ?? e): StudioEl[] => {
      const l = line(words);
      if (!l.text) return [];
      const fitted = Math.floor(Math.min(size, 900 / Math.max(1, l.text.length * 0.56)));
      return [{ kind: "label", at: l.times[0]!, style, text: l.text, times: l.times, x, y: round(y), size: fitted, align: "center", ...(until < e ? { until: round(until) } : {}) }];
    };
    const els: StudioEl[] = [];
    /** The words this part writes itself; the captions say the others. */
    const shown: TimedWord[] = [];
    const oblique = FONT_WIDTH.barlow;

    /** Small line, big word, line under it: above the head, or on the chest when there is no room. */
    const stackAbove = (words: { top: TimedWord[]; under: TimedWord[] }, next?: (typeof more)[number], after?: number) => {
      const write = next ? clean(next.main.text) : text;
      const underH = words.under.length ? 78 : 0;
      const topH = words.top.length ? 74 : 0;
      const roomUp = H - 14 - 120 - underH - topH;
      const fits = roomUp >= 110;
      const size = Math.floor(Math.min(fit(write.toUpperCase(), 300, 880), (fits ? roomUp : 230) / 0.84));
      const base = fits ? H - 14 : Math.min(1660, head.y1 + 40 + topH + size * 0.84 + underH);
      const yBig = round(base - underH - size * 0.42);
      const until = next ? after : (more[0]?.start_s ?? e);
      const wordAt = next ? round(clamp(next.main.start_s, s, e - 0.5)) : bigAt;
      const word: Extract<StudioEl, { kind: "big" }> = { kind: "big", skin: "black", at: wordAt, text: write.toUpperCase(), x: X, y: yBig, size, tone: "gloss" };
      // Over the head, but whole in the frame when the speaker stands to one side.
      const inside = (half: number) => round(half >= W / 2 - WORD_EDGE ? W / 2 : clamp(X, half + WORD_EDGE, W - half - WORD_EDGE));
      const box = bigWordBox(word, "archivo");
      word.x = inside((box.x1 - box.x0) / 2);
      els.push(...small(words.top, yBig - size * 0.42 - 38, 56, "arc", clamp(X - size * 0.3, 300, 700), until));
      els.push({ ...word, out: next ? round(Math.max(wordAt + 0.3, (after ?? e) - 0.26)) : out });
      els.push(...small(words.under, base - 34, 58, "under", inside((line(words.under).text.length * 58 * 0.56) / 2), until));
      shown.push(...words.top, ...(next ? [next.main] : main ? [main] : []), ...words.under);
    };
    /** The oblique title over the head. `floor` = the lowest its letters may go. */
    const title = (floor: number, when = bigAt) => {
      const size = Math.floor(Math.min(fit(text.toUpperCase(), 250, 800 / oblique), Math.max(80, (floor - 130) / 0.9)));
      const y = round(floor - size * 0.45);
      els.push({ kind: "big", skin: "black", at: when, text: text.length <= 9 && text === text.toLowerCase() ? text[0]!.toUpperCase() + text.slice(1) : text.toUpperCase(), x: 540, y, size, tone: "deep", italic: true, tilt: -2, out });
      if (main) shown.push(main);
      return { y, size };
    };

    // A wave of dots opens every part but the first.
    if (index > 0) els.push({ kind: "dotWave", at: s, x: X, y: round(H + 150), behind: true });

    switch (scene) {
      case "behind": {
        const h = 457;
        const w = 365;
        const bottom = H + 154;
        const y = round(Math.max(330 + h / 2, bottom - h / 2));
        els.push({ kind: "framed", behind: true, mono: true, at: at(0.03), out: e, items: [{ src: part.media[0]!, x: X, y, w, h, tilt: 0, at: at(0.03) }] });
        if (text) title(y - h / 2 - 34);
        const tags = tagsFor(part, 2);
        const tagY = round(y - h * 0.3);
        tags.forEach((tag, i) => {
          const said = part.words.find((x) => clean(x.text).toUpperCase() === tag)?.start_s;
          els.push({ kind: "tag", at: round(clamp(Math.max(said ?? 0, s + 0.12 + i * 0.12), s, e - 0.4)), text: tag, x: i === 0 ? round(X - w / 2 - 90) : round(X + w / 2 + 90), y: tagY, side: i === 0 ? -1 : 1 });
        });
        break;
      }
      case "stairs": {
        const flip = stairs++ % 2 === 1;
        const spots = stairSpots(head, Math.min(3, part.media.length), flip);
        // The reference's rhythm: the first at once, the second after a quarter, the third near 70%.
        const rhythm = [0.04, 0.24, 0.7];
        const gap = Math.max(0.3, dur * 0.2);
        els.push({
          kind: "framed",
          at: at(0.05),
          items: spots.map((spot, i) => ({ ...spot, src: part.media[i]!, at: at(Math.max(i * gap, Math.min(rhythm[i]! * dur, dur - 0.9 + i * 0.05))) })),
        });
        els.push({ kind: "burst", at: at(0.1), x: round(flip ? W - 300 : 300), y: round(H + 60), r: 62 });
        break;
      }
      case "column": {
        const spots = columnSpots(head, Math.min(3, part.media.length), rightSide);
        // The word first, then the cards (as in the reference); a word said late lets the cards come first.
        const start = at(text && bigAt - s <= 0.9 ? clamp(bigAt - s + 0.45, dur * 0.15, dur * 0.42) : 0.18);
        if (text) stackAbove({ top: lead, under: tail });
        els.push({ kind: "swing", at: start, side: rightSide ? 1 : -1, y0: round(spots[0]!.y - spots[0]!.h / 2 + 10), y1: round(spots.at(-1)!.y + 80) });
        els.push({ kind: "framed", at: start, items: spots.map((spot, i) => ({ ...spot, src: part.media[i]!, at: at(start - s + 0.14 + i * 0.07) })) });
        break;
      }
      case "mobile":
      case "polaroid": {
        if (text) stackAbove({ top: lead, under: tail });
        els.push(...pictureShow(scene, { media: part.media, tags: photoWords(part) }, { s, e, head, side: pictureSide }));
        break;
      }
      case "full": {
        const media = crispFirst(part.media, input.crisp);
        const clip = fullWindow(s, e, main ? bigAt : undefined);
        const seenThen = (w: TimedWord) => w.end_s <= clip.from || w.start_s >= clip.to;
        if (text && !clip.coversWord) stackAbove({ top: lead.filter(seenThen), under: tail.filter(seenThen) });
        els.push(...pictureShow("full", { media, tags: [] }, { s, e, head, side: 1, ...(main ? { bigAt } : {}) }));
        break;
      }
      case "name": {
        if (!text) break;
        const size = Math.floor(Math.min(fit(text.toUpperCase(), 290, 800), Math.max(100, (H - 60) / 0.9)));
        // Right behind the head: the hair covers a little of its middle, as in the reference.
        const y = round(H + 0.02 * size - 0.18 * size);
        const word: Extract<StudioEl, { kind: "big" }> = { kind: "big", skin: "black", glow: true, at: bigAt, text: text.toUpperCase(), x: X, y, size, tone: "gloss", behind: input.cutout, out };
        // Too much of it hidden (a wide or close head): it moves up until it can be read.
        let steps = 0;
        while (word.behind && hidden(bigWordBox(word, "archivo")) > MAX_HIDDEN_WORD && word.y - word.size * 0.42 > 210 && steps < 40) {
          word.y = round(word.y - 12);
          steps++;
        }
        if (!word.behind || word.y - word.size * 0.42 <= 210) {
          // No cut-out, or no room above: the word stands clear of the face.
          if (H - 24 - word.size * 0.84 >= 170) word.y = round(H - 24 - word.size * 0.42);
          else word.y = round(Math.min(1600, head.y1 + 60 + word.size * 0.42));
          word.behind = false;
        }
        if (steps > 0) moved++;
        els.push(word);
        els.push(...small(lead, word.y - word.size * 0.42 - 44, 58, "arc", clamp(X - word.size * 0.35, 320, 700)));
        shown.push(...lead, ...(main ? [main] : []));
        break;
      }
      case "legs": {
        els.push({ kind: "floor", at: s, y: round(Math.min(1500, head.y1 + 330)), out: e, behind: true });
        if (!text) break;
        title(H - 34);
        els.push(...small(lead, Math.max(120, H - 34 - 250), 54, "arc", 420).filter(() => H > 480));
        if (H > 480) shown.push(...lead);
        const strong = [...tail].sort((a, b) => clean(b.text).length - clean(a.text).length)[0];
        const upTo = strong ? tail.indexOf(strong) : -1;
        if (strong && upTo >= 0) {
          const before = tail.slice(0, upTo);
          const word = clean(strong.text).toUpperCase();
          const size = fit(word, 215, 780);
          const y = round(clamp(Math.max(1380, head.y1 + 260), 0, 1560));
          els.push({ kind: "chest", at: round(clamp((before[0] ?? strong).start_s, s, e - 0.5)), mainAt: round(clamp(strong.start_s, s, e - 0.45)), top: line(before).text, main: word, x: 540, y, size });
          els.push({ kind: "burst", at: at(bigAt - s + 0.3), x: 830, y: round(H + 20), r: 58 });
          shown.push(...before, strong);
        }
        break;
      }
      case "stack": {
        const follow = part.choice.block === "follow";
        if (text) stackAbove({ top: lead, under: follow ? [] : tail });
        if (follow) {
          const click = round(clamp((input.followAt ?? s + dur * 0.5) + 0.5, s + 0.6, e - 0.1));
          els.push({ kind: "follow", at: at(0.1), text: input.followText, clickAt: click, y: 1650 });
          quiet.push([s, e]);
        }
        break;
      }
    }

    more.forEach((phrase, i) => stackAbove({ top: phrase.lead, under: phrase.tail }, phrase, more[i + 1]?.start_s ?? e));

    // Small squares light up beside the speaker, and whenever nothing new has come for a moment.
    const pixels = (when: number, side: 1 | -1, y: number, seed: string) =>
      els.push({ kind: "blocks", at: when, x: round(clamp(X + side * 330, 110, 970)), y: round(clamp(y, 150, 1300)), seed: `${input.seed}-${part.n}-${seed}`, behind: true });
    pixels(at(0.1), -1, H + 60, "a");
    // And round every big word as it lands, on both sides of the head.
    for (const word of els.filter((el) => el.kind === "big")) {
      pixels(round(clamp(word.at + 0.04, s, e - 0.3)), 1, word.y - word.size * 0.35, `w${word.at}`);
      pixels(round(clamp(word.at + 0.2, s, e - 0.3)), -1, H + 230, `v${word.at}`);
    }
    for (let guard = 0; guard < 14; guard++) {
      const times = [s, ...eventTimes(els).filter((t) => t > s && t < e), e];
      let gap = 0;
      let from = s;
      for (let i = 1; i < times.length; i++) if (times[i]! - times[i - 1]! > gap) [gap, from] = [times[i]! - times[i - 1]!, times[i - 1]!];
      if (gap <= QUIET_S) break;
      const side = guard % 2 === 0 ? 1 : -1;
      pixels(round(from + gap / 2), side, H + 120 + ((guard * 170) % 420), String(guard));
      filled++;
    }
    const times = [s, ...eventTimes(els).filter((t) => t > s && t < e), e];
    longest = Math.max(longest, ...times.slice(1).map((t, i) => t - times[i]!));
    events += times.length - 2;
    zooms.push({ start: s, end: e, from: 1, to: 1.035 });

    // The captions say the words the part does not write itself.
    const written = writtenStretches(part.words, shown, s, e);
    const clip = els.find((el) => el.kind === "full");
    quiet.push(...(clip?.kind === "full" ? speakDuring(written, clip.at, clip.out) : written));

    if (part.media.length > 0) cardPlaces.push({ part: part.n, show: scene === "behind" || scene === "stairs" || scene === "column" || isPictureStyle(scene) ? scene : "none" });
    const placed = placeOfWord(els, head);
    if (placed) wordPlaces.push({ part: part.n, place: placed });
    const big = els.find((el): el is Extract<StudioEl, { kind: "big" }> => el.kind === "big");
    if (big) wordSpots.push({ part: part.n, head: { ...head }, word: { kind: "big", x: big.x ?? 540, y: big.y, size: big.size, behind: big.behind === true, ...(big.behind ? {} : { drops: true }) } });
    const fix = input.wordFixes?.find((f) => f.part === part.n);
    beats.push({ start: s, end: e, els: fullOnTop(fix ? fixWords(els, fix, head) : els) });
  });

  const total = input.parts.length ? input.parts.at(-1)!.end_s - input.parts[0]!.start_s : 0;
  return {
    beats,
    whips: [],
    washes: [],
    blurs,
    shots,
    zooms,
    quiet,
    as_is: asIs,
    cuts: withRibbon(cuts),
    ...(drop ? { drop } : {}),
    camera: "push",
    texture: "clean",
    fonts: "archivo",
    tempo: tempoOf((input.looks ?? CLASSIC_LOOKS).pace),
    busy: { longest_gap_s: round(longest), per_10s: total > 0 ? round((events / total) * 10) : 0, filled, parts_measured: measured, words_moved: moved },
    word_places: wordPlaces,
    card_places: cardPlaces,
    word_spots: wordSpots,
  };
}

/** What StudioReel needs besides the layout to draw it as Black Studio. */
export const BLACK_VARIANT: Pick<StudioReelProps, "variant"> = { variant: "black" };
