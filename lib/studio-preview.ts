// What the worker draws for the QA boxes' live preview (lib/qa-preview.ts): per part one moment, the
// scene without its big word and cards (plate), the big word alone and the speaker alone, and where
// each way of showing the pictures puts the cards. Pure; lib/edit-flow.ts renders and saves them.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { CardShow } from "@/lib/card-fix";
import type { CardSpot, PartPreview } from "@/lib/qa-preview";
import { CLOCK_CARD_SCALE } from "@/lib/studio-blocks";
import type { StudioLayout } from "@/lib/studio-layout";
import type { StudioBeat, StudioEl } from "@/remotion/studio/StudioReel";

const BIG = new Set<StudioEl["kind"]>(["big", "retro", "stack"]);
const PICTURE_CARDS = new Set<StudioEl["kind"]>(["reels", "photos", "wall", "framed", "mobile", "full", "polaroid"]);

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * The moment shown: late in the part and after the big word has landed (a word comes when it is
 * said, often near the part's end), never in a cut. Before a word that ends early.
 */
export const WORD_LANDED_S = 0.7;
const CUT_CLEAR_S = 0.22;
export function previewMoment(beat: StudioBeat): number {
  let t = beat.end - 0.45;
  for (const el of beat.els) {
    if (!BIG.has(el.kind)) continue;
    const landed = el.kind === "retro" && el.writeUntil !== undefined ? Math.max(el.at, el.writeUntil) + 0.2 : el.at + WORD_LANDED_S;
    t = Math.max(t, landed);
    if (el.until !== undefined) t = Math.min(t, el.until - 0.15);
  }
  // Clear of the cuts into and out of the part (a cut blurs the picture 0.2 s either side).
  return round(Math.max(beat.start + Math.min(CUT_CLEAR_S, (beat.end - beat.start) / 2), Math.min(t, beat.end - CUT_CLEAR_S)));
}

/** The words and what is drawn for them (the mouse writing it, its loop or underline). */
function isWordThing(el: StudioEl, wordYs: number[]): boolean {
  return BIG.has(el.kind) || el.kind === "drag" || (el.kind === "loop" && wordYs.some((y) => Math.abs(el.y - y) < 60));
}
const wordYs = (beat: StudioBeat) => beat.els.flatMap((el) => (BIG.has(el.kind) && "y" in el ? [el.y] : []));

/** The scene without its big word and picture cards. */
export function plateBeat(beat: StudioBeat): StudioBeat {
  const ys = wordYs(beat);
  return { start: beat.start, end: beat.end, els: beat.els.filter((el) => !isWordThing(el, ys) && !PICTURE_CARDS.has(el.kind)) };
}

/** Only the big word (null when the part has none). */
export function wordBeat(beat: StudioBeat): StudioBeat | null {
  const ys = wordYs(beat);
  const els = beat.els.filter((el) => BIG.has(el.kind) || (el.kind === "loop" && ys.some((y) => Math.abs(el.y - y) < 60)));
  return els.length ? { start: beat.start, end: beat.end, els } : null;
}

/** Where the part's picture cards rest, with the picture each shows (media label → stock card id). */
export function cardSpotsOf(beat: StudioBeat, idOf: Record<string, string | undefined>): CardSpot[] {
  const out: CardSpot[] = [];
  const add = (x: number, y: number, w: number, h: number, tilt: number, src?: string) => {
    const id = src ? idOf[src] : undefined;
    out.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), tilt: round(tilt), ...(id ? { id } : {}) });
  };
  for (const el of beat.els) {
    if (el.kind === "reels") {
      const k = el.orbit ? CLOCK_CARD_SCALE : 1;
      for (const it of el.items) add(it.x, it.y, el.w * k, el.h * k, it.tilt, it.src);
    } else if (el.kind === "photos" || el.kind === "framed" || el.kind === "polaroid") {
      for (const it of el.items) add(it.x, it.y, it.w, it.h, it.tilt, it.src);
    } else if (el.kind === "mobile") {
      add(el.x, el.y, el.w, el.h, 0, el.src);
    } else if (el.kind === "full") {
      add(540, 960, 1080, 1920, 0, el.src);
    } else if (el.kind === "wall") {
      for (const it of el.items) if (it.src) add(it.x, it.y, it.w, it.h, 0, it.src);
    }
  }
  return out.slice(0, 12);
}

/** The ways of showing a part's pictures worth a preview, for how many pictures it has. */
export function cardOptions(pictures: number, cutout: boolean, black = false): Option[] {
  if (pictures <= 0) return [];
  const both = ["mobile", "full", "polaroid"] as const;
  if (black) return [...(pictures >= 2 ? (["stairs", "column"] as const) : []), ...(cutout ? (["behind"] as const) : []), ...both];
  return [...(pictures >= 2 ? (["circle"] as const) : []), ...(pictures >= 2 && cutout ? (["wall"] as const) : []), ...(pictures >= 2 ? (["two"] as const) : []), "one", ...both];
}

/** Storage path of one preview picture: beside the video's runs, one flat folder (easy to list and delete). */
export function previewPathFor(brandId: string, videoId: string, run: string, name: string): string {
  return `final/${brandId}/${videoId}/previews/${run}-${name}`;
}

type Option = Exclude<CardShow, "auto" | "none">;
export type PreviewStill = { t: number; layer: "plate" | "word" | "person"; beats: StudioBeat[]; out: string };

/**
 * What to draw for the preview and what to save: per part with a big word or pictures, the moment,
 * the three pictures (local files for now) and the cards of every way of showing them. `options`
 * lays the video out again with one part's pictures shown another way (lib/studio-layout.ts).
 */
export function studioPreviewPlan(input: {
  system: StudioLayout;
  cutout: boolean;
  /** Black Studio (lib/black-layout.ts): its own ways of showing pictures. */
  black?: boolean;
  parts: { n: number; pictures: string[] }[];
  idOf: Record<string, string | undefined>;
  workDir: string;
  options: (part: number, show: Option) => StudioLayout;
}): { stills: PreviewStill[]; previews: PartPreview[] } {
  const stills: PreviewStill[] = [];
  const previews: PartPreview[] = [];
  input.parts.forEach((part, i) => {
    const beat = input.system.beats[i];
    if (!beat) return;
    const spot = input.system.word_spots.find((w) => w.part === part.n);
    const word = wordBeat(beat);
    if (!spot && part.pictures.length === 0) return;
    const t = previewMoment(beat);
    const file = (name: string) => path.join(input.workDir, `qa-preview-p${part.n}-${name}`);
    stills.push({ t, layer: "plate", beats: [plateBeat(beat)], out: file("plate.jpg") });
    if (spot && word) stills.push({ t, layer: "word", beats: [word], out: file("word.png") });
    if (input.cutout) stills.push({ t, layer: "person", beats: [], out: file("person.png") });
    let cards: PartPreview["cards"];
    if (part.pictures.length > 0) {
      cards = { auto: cardSpotsOf(beat, input.idOf) };
      for (const option of cardOptions(part.pictures.length, input.cutout, input.black)) {
        try {
          const other = input.options(part.n, option).beats[i];
          if (other) cards[option] = cardSpotsOf(other, input.idOf);
        } catch {
          // A way that cannot be laid out is simply not previewed.
        }
      }
    }
    previews.push({
      part: part.n,
      t,
      plate: file("plate.jpg"),
      ...(input.cutout ? { person: file("person.png") } : {}),
      ...(spot && word ? { word: { src: file("word.png"), spot: spot.word, head: spot.head } } : {}),
      ...(cards ? { cards } : {}),
    });
  });
  return { stills, previews };
}

/**
 * Uploads the preview pictures that were drawn and gives the previews with their storage paths. A
 * part whose scene picture is missing is left out; a missing word or speaker picture only drops that
 * layer. Never throws: the preview is a help, not part of the video.
 */
export async function savePreviews(
  previews: PartPreview[],
  files: { upload(path: string, bytes: Uint8Array, contentType: string): Promise<void> },
  pathOf: (name: string) => string,
): Promise<PartPreview[]> {
  const out: PartPreview[] = [];
  const put = async (local: string | undefined): Promise<string | null> => {
    if (!local) return null;
    try {
      if ((await stat(local)).size === 0) return null;
      const target = pathOf(path.basename(local).replace(/^qa-preview-/, ""));
      await files.upload(target, new Uint8Array(await readFile(local)), local.endsWith(".png") ? "image/png" : "image/jpeg");
      return target;
    } catch {
      return null;
    }
  };
  for (const p of previews) {
    const plate = await put(p.plate);
    if (!plate) continue;
    const person = await put(p.person);
    const word = p.word ? await put(p.word.src) : null;
    out.push({
      part: p.part,
      t: p.t,
      plate,
      ...(person ? { person } : {}),
      ...(p.word && word ? { word: { ...p.word, src: word } } : {}),
      ...(p.cards ? { cards: p.cards } : {}),
    });
  }
  return out;
}
