// The QA boxes' live preview (owner, 18 Dec 2026: "jab hum words ko upar ya neeche karte hain, pata
// nahi chalta scene mein kaise dikh rahe hain"). When a Studio Pop video is drawn, the worker also
// saves, per part, a few small pictures of one moment (lib/studio-preview.ts):
//   plate  = the scene without its big word and picture cards,
//   word   = only the big word, on a see-through background (the system's place, before any fix),
//   person = only the cut-out speaker, on a see-through background (when there is a cut-out),
// and where each way of showing the pictures puts the cards. The admin page then lays them on top of
// each other and moves the word with the same rule the video uses (lib/word-fix.ts fixedWord), so a
// word "behind the person" is hidden exactly as much as in the video. Small and pure (zod only), so
// the admin page can use it.
import { z } from "zod";
import { placedSpots, type CardPlace, type CardShow } from "@/lib/card-fix";

/** The preview pictures are this size of the 1080 x 1920 frame (432 x 768). */
export const PREVIEW_SCALE = 0.4;
export const FRAME_W = 1080;
export const FRAME_H = 1920;

const box = z.object({ x0: z.number(), x1: z.number(), y0: z.number(), y1: z.number() });
/** One picture card: its centre, size and tilt in the 1080 x 1920 frame, and which picture (stock card id). */
export const cardSpotSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), tilt: z.number(), id: z.string().max(200).optional() });
export type CardSpot = z.infer<typeof cardSpotSchema>;
const spots = z.array(cardSpotSchema).max(12);

export const partPreviewSchema = z.object({
  part: z.number().int().min(1).max(40),
  /** The moment shown (s). */
  t: z.number(),
  /** Storage paths (the page signs them). */
  plate: z.string().max(300),
  person: z.string().max(300).optional(),
  word: z
    .object({
      src: z.string().max(300),
      spot: z.object({ kind: z.enum(["big", "retro", "stack"]), x: z.number(), y: z.number(), size: z.number(), behind: z.boolean(), drops: z.boolean().optional() }),
      head: box,
    })
    .optional(),
  /** Where the cards sit for each way of showing them (auto = the system's choice). */
  cards: z.object({ auto: spots, circle: spots.optional(), wall: spots.optional(), two: spots.optional(), one: spots.optional(), stairs: spots.optional(), column: spots.optional(), behind: spots.optional(), mobile: spots.optional(), full: spots.optional(), polaroid: spots.optional() }).optional(),
});
export type PartPreview = z.infer<typeof partPreviewSchema>;
/** The same, with signed links in place of the storage paths (what the page gets). */
export type SignedPreview = PartPreview;

/**
 * The cards to draw for a way of showing them, without the pictures the team left out. Round the
 * head and the wall need two pictures or more; with fewer, one picture beside the speaker (as the video).
 */
export function previewCards(cards: PartPreview["cards"], show: CardShow, hidden: string[], pictureIds: string[], place?: CardPlace): CardSpot[] {
  const spots = previewCardsAt(cards, show, hidden, pictureIds);
  const placed = show === "two" || show === "one" ? placedSpots(place, spots.length) : null;
  return placed ? spots.map((s, k) => ({ ...s, ...(placed[k] ?? {}) })) : spots;
}

function previewCardsAt(cards: PartPreview["cards"], show: CardShow, hidden: string[], pictureIds: string[]): CardSpot[] {
  if (!cards || show === "none") return [];
  const left = pictureIds.filter((id) => !hidden.includes(id));
  if (left.length === 0) return [];
  const keep = (list: CardSpot[] | undefined) => (list ?? []).filter((s) => !s.id || !hidden.includes(s.id));
  if ((show === "circle" || show === "wall") && left.length < 2) {
    const one = cards.one?.[0] ?? cards.auto[0];
    return one ? [{ ...one, id: left[0] }] : [];
  }
  if ((show === "stairs" || show === "column") && left.length < 2) {
    const one = cards.behind?.[0] ?? cards.auto[0];
    return one ? [{ ...one, id: left[0] }] : [];
  }
  const list = show === "auto" ? keep(cards.auto) : keep(cards[show] ?? cards.auto);
  // A spot whose picture was left out is filled by a picture still in (the video re-lays them).
  if (list.length === 0 && show !== "auto") {
    const first = (cards[show] ?? [])[0];
    return first ? [{ ...first, id: left[0] }] : [];
  }
  return list;
}

/**
 * The previews with short signed links in place of the storage paths (the page cannot read the
 * private bucket). A part whose scene picture cannot be signed is left out; a missing word or speaker
 * link drops only that layer.
 */
export async function signPreviews(previews: PartPreview[], sign: (path: string) => Promise<string | null>): Promise<SignedPreview[]> {
  const out = await Promise.all(
    previews.map(async (p) => {
      const [plate, person, word] = await Promise.all([sign(p.plate), p.person ? sign(p.person) : null, p.word ? sign(p.word.src) : null]);
      if (!plate) return null;
      return { ...p, plate, ...(person ? { person } : { person: undefined }), ...(p.word && word ? { word: { ...p.word, src: word } } : { word: undefined }) };
    }),
  );
  return out.filter((p): p is NonNullable<typeof p> => p !== null).map((p) => JSON.parse(JSON.stringify(p)) as SignedPreview);
}
