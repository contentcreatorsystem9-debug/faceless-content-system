import { z } from "zod";
import type { TimedWord } from "@/lib/broll";
import { normalizeToken } from "@/lib/captions";
import type { Beat } from "@/lib/style-kits";
import { STUDIO_MAX_MEDIA } from "@/lib/studio-blocks";
import { studioDirectionSchema } from "@/lib/studio-director";
import { studioBackgroundSchema, type StudioBackground } from "@/lib/studio-background";
import { WORD_FIX_LIMITS, WORD_PLACES, type WordFix, type WordPlace } from "@/lib/word-fix";
import { CARD_PLACES, CARD_SHOWS, cardShowsFor, MAX_HIDDEN_CARDS, type CardFix, type CardShow, type PlacedShow } from "@/lib/card-fix";
import { partPreviewSchema, signPreviews, type PartPreview } from "@/lib/qa-preview";
import { FACE_ADJUST, HEX_COLOUR, ICON_NAMES, isStudioTemplate, TEMPLATE_H, TEMPLATE_IDS, TEMPLATE_W, type FaceAdjust, type FaceFit, type IconName, type TemplatePart } from "@/lib/templates";

// A real video drawn on the client's template (owner, 7 Dec 2026). Pure.
//
// The scene director's timed beats become the template's PARTS: the hook and the ask stay on the
// speaker; every other part may show one stock clip or photo, which an admin chooses on
// the automatic B-roll pick (or "none": then that part gets a design over the speaker instead: an
// icon, a keyword box, a big number). On-screen words always come from the script itself:
// a keyword must be words that are said in that part, a big number only when a number is said.

export const stockCardSchema = z.object({
  id: z.string().min(1).max(200),
  kind: z.enum(["video", "photo"]),
  provider: z.enum(["Pexels", "Pixabay"]),
  thumb: z.string().max(2000),
  play: z.string().max(2000).nullable(),
  file: z.string().min(1).max(2000),
  width: z.number().min(0),
  height: z.number().min(0),
  duration_s: z.number().min(0),
  credit: z.object({
    provider: z.enum(["Pexels", "Pixabay"]),
    video_url: z.string(),
    author: z.string().nullable(),
    author_url: z.string().nullable(),
  }),
});

const timedText = z.object({ text: z.string().min(1).max(40), at_s: z.number().min(0) });

export const templatePartSchema = z.object({
  n: z.number().int().min(1),
  role: z.enum(["hook", "point", "cta"]),
  start_s: z.number().min(0),
  end_s: z.number().min(0),
  /** The words said in this part (shown to the admin). */
  line: z.string().max(800),
  /** English stock search words (points only), and a second search to try. */
  search: z.string().max(120).nullable(),
  backup: z.string().max(120).nullable(),
  icon: z.enum(ICON_NAMES).optional(),
  keyword: timedText.optional(),
  giant: timedText.optional(),
});
export type TemplatePartDraft = z.infer<typeof templatePartSchema>;

/** What the editor draws: the template and each part with its chosen clip or photo (null = a design). */
export const faceFitSchema = z.object({
  x: z.number().min(0).max(TEMPLATE_W),
  y: z.number().min(0).max(TEMPLATE_H),
  size: z.number().min(20).max(TEMPLATE_H),
});
export const faceAdjustSchema = z.object({
  x: z.number().int().min(-FACE_ADJUST.max).max(FACE_ADJUST.max),
  y: z.number().int().min(-FACE_ADJUST.max).max(FACE_ADJUST.max),
  zoom: z.number().min(FACE_ADJUST.zoom_min).max(FACE_ADJUST.zoom_max),
});

/** One part's big word fixed by hand in the QA box "Words on screen" (lib/studio-layout.ts applyWordFix). */
export const wordFixSchema = z.object({
  part: z.number().int().min(1).max(40),
  place: z.enum(WORD_PLACES),
  size: z.number().min(WORD_FIX_LIMITS.size_min).max(WORD_FIX_LIMITS.size_max),
  dx: z.number().int().min(-WORD_FIX_LIMITS.move_max).max(WORD_FIX_LIMITS.move_max),
  dy: z.number().int().min(-WORD_FIX_LIMITS.move_max).max(WORD_FIX_LIMITS.move_max),
  hide: z.boolean(),
});

/** One part's picture cards fixed by hand in the QA box "Cards on screen". */
export const cardFixSchema = z.object({
  part: z.number().int().min(1).max(40),
  show: z.enum(CARD_SHOWS),
  hide: z.array(z.string().min(1).max(200)).max(MAX_HIDDEN_CARDS),
  renew: z.boolean().optional(),
  /** With renew: the team's own words to look for (replaces the part's search for good). */
  search: z.string().trim().min(2).max(80).optional(),
  /** With show two / one: where the pictures sit. */
  place: z.enum(CARD_PLACES).optional(),
});

/**
 * "B-roll per scene" (owner, 19 Dec 2026), every template: per part, a new clip (the AI picks it,
 * optionally from the team's own search words) or no clip (the template draws a design there).
 * A part left as it is sends nothing.
 */
export const BROLL_ACTIONS = ["new", "none"] as const;
export const brollFixSchema = z.object({
  part: z.number().int().min(1).max(40),
  action: z.enum(BROLL_ACTIONS),
  search: z.string().trim().min(2).max(80).optional(),
});
export type BrollFix = z.infer<typeof brollFixSchema>;

export const templatePlanSchema = z.object({
  template: z.enum(TEMPLATE_IDS),
  parts: z
    .array(
      templatePartSchema.extend({
        media: stockCardSchema.nullable(),
        /** Studio Pop: the other pictures that also fitted this part (reel cards, wall cards, a phone feed). */
        more_media: z.array(stockCardSchema).max(STUDIO_MAX_MEDIA - 1).optional(),
      }),
    )
    .min(1)
    .max(40),
  /** Studio Pop: the block and words of each part (lib/studio-director.ts). Kept for re-edits. */
  studio: studioDirectionSchema.optional(),
  /** When the word "follow" is said (the Follow button is pressed then). */
  follow_at_s: z.number().min(0).optional(),
  /** Where the face is on the face picture (lib/face-find.ts); null = looked, none found. Kept for re-edits. */
  face_fit: faceFitSchema.nullable().optional(),
  /** The team's nudge from the re-edit box (owner, 11 Dec 2026). */
  face_adjust: faceAdjustSchema.nullable().optional(),
  /** "No circle in this video": the template's other split shapes only. */
  no_circle: z.boolean().optional(),
  /** The brand's own colour (#RRGGBB) when the video was planned; absent = the template's colours. Kept for re-edits. */
  colour: z.string().regex(HEX_COLOUR).nullable().optional(),
  /** Studio Pop: what stands behind the cut-out speaker (lib/studio-background.ts), read like the colour. Kept for re-edits. */
  background: studioBackgroundSchema.nullable().optional(),
  /** Studio Pop: the team's hand fixes of the big words (QA box "Words on screen"). Kept for re-edits. */
  word_fixes: z.array(wordFixSchema).max(40).optional(),
  /** Studio Pop: where the system put each part's big word in the last edit (shown in the QA box). */
  word_places: z
    .array(z.object({ part: z.number().int().min(1).max(40), place: z.enum(["behind", "front", "above", "chest"]) }))
    .max(40)
    .optional(),
  /** Studio Pop: the team's hand fixes of the picture cards (QA box "Cards on screen"). Kept for re-edits. */
  card_fixes: z.array(cardFixSchema).max(40).optional(),
  /**
   * Parts that get NEW pictures on the next edit ("Pick new B-roll" on an upload, or "New pictures"
   * in the Cards box): fresh stock offers, the AI's picture check, never a clip this video already
   * has. Used once: the edit that fetches them saves the plan without it (lib/broll-renew.ts).
   */
  renew_parts: z.array(z.number().int().min(1).max(40)).max(40).optional(),
  /** Studio Pop: how the system showed each part's pictures in the last edit (shown in the QA box). */
  card_places: z
    .array(z.object({ part: z.number().int().min(1).max(40), show: z.enum(["phone", ...CARD_SHOWS.filter((s) => s !== "auto")] as [PlacedShow, ...PlacedShow[]]) }))
    .max(40)
    .optional(),
  /** Studio Pop: the QA boxes' live preview pictures of the last edit (lib/qa-preview.ts). */
  previews: z.array(partPreviewSchema).max(40).optional(),
});
export type TemplatePlan = z.infer<typeof templatePlanSchema>;

/** What the re-edit box shows about the face of a template video (QA queue, Upload & Edit). */
/** `measured` = the face finder has looked (videos drawn before 11 Dec 2026 have not: it looks on their next redraw). */
export type FaceSettings = {
  template: TemplatePlan["template"];
  measured: boolean;
  fit: FaceFit | null;
  adjust: FaceAdjust | null;
  noCircle: boolean;
  /** The colour this video was drawn with (null = the template's own) and, on a studio template, what stands behind the speaker. */
  look: { colour: string | null; background: StudioBackground | null };
  /** Studio Pop: each part's big word and its saved fix, for the "Words on screen" box. Null = not Studio Pop. */
  words: { parts: { part: number; text: string; placed?: Exclude<WordPlace, "auto"> }[]; fixes: WordFix[] } | null;
  /** Studio Pop: each part's pictures and their saved fix, for the "Cards on screen" box. Null = not Studio Pop. */
  cards: {
    parts: { part: number; line: string; search: string | null; placed?: PlacedShow; pictures: { id: string; thumb: string; kind: "video" | "photo" }[] }[];
    fixes: CardFix[];
    /** The ways this template can show pictures (lib/card-fix.ts cardShowsFor). */
    shows: CardShow[];
  } | null;
  /** Studio Pop: the live preview pictures of the last edit per part (storage paths here; the page signs them). */
  previews: PartPreview[];
  /** Other templates: each middle part's clip and search, for the "B-roll per scene" box. Null on Studio Pop (its Cards box does this). */
  broll: { parts: { part: number; line: string; search: string | null; picture: { id: string; thumb: string; kind: "video" | "photo" } | null }[] } | null;
};

/** The face settings saved in a template plan. Pure. */
export function faceSettingsOf(plan: TemplatePlan): FaceSettings {
  return {
    template: plan.template,
    measured: plan.face_fit !== undefined,
    fit: plan.face_fit ?? null,
    adjust: plan.face_adjust ?? null,
    noCircle: plan.no_circle ?? false,
    look: { colour: plan.colour ?? null, background: plan.background ?? null },
    words:
      isStudioTemplate(plan.template) && plan.studio
        ? {
            parts: plan.studio.parts
              .filter((p) => (p.big ?? "").trim())
              .map((p) => {
                const placed = plan.word_places?.find((w) => w.part === p.n)?.place;
                return { part: p.n, text: p.big!.trim().toUpperCase(), ...(placed ? { placed } : {}) };
              }),
            fixes: plan.word_fixes ?? [],
          }
        : null,
    cards:
      isStudioTemplate(plan.template) && plan.studio
        ? {
            parts: plan.parts
              .map((p) => {
                const all = p.media ? [p.media, ...(p.more_media ?? [])] : [];
                const placed = plan.card_places?.find((c) => c.part === p.n)?.show;
                return {
                  part: p.n,
                  line: p.line.slice(0, 90),
                  search: p.search,
                  ...(placed ? { placed } : {}),
                  pictures: all.map((m) => ({ id: m.id, thumb: m.thumb, kind: m.kind })),
                };
              })
              .filter((p) => p.pictures.length > 0),
            fixes: plan.card_fixes ?? [],
            shows: cardShowsFor(plan.template),
          }
        : null,
    previews: isStudioTemplate(plan.template) ? (plan.previews ?? []) : [],
    broll:
      isStudioTemplate(plan.template)
        ? null
        : {
            parts: plan.parts
              .filter((p) => p.role === "point")
              .map((p) => ({
                part: p.n,
                line: p.line.slice(0, 90),
                search: p.search,
                picture: p.media ? { id: p.media.id, thumb: p.media.thumb, kind: p.media.kind } : null,
              })),
          },
  };
}

/** Words that point to each icon (English and Roman Urdu / Hindi). The first match wins. */
const ICON_WORDS: [IconName, string[]][] = [
  ["money", ["money", "paisa", "paise", "paisay", "rupay", "rupees", "rupee", "rent", "kiraya", "price", "qeemat", "keemat", "dollar", "dollars", "profit", "kamai", "income", "salary", "fees", "fee", "cost", "budget", "bill", "bills", "loan", "sales"]],
  ["home", ["home", "ghar", "house", "flat", "apartment", "property", "plot", "makaan", "makan", "room", "kamra"]],
  ["bed", ["bed", "mattress", "sona", "neend", "sleep", "hotel", "guest", "guests"]],
  ["users", ["log", "logon", "logo", "dost", "doston", "friends", "friend", "clients", "client", "customers", "customer", "team", "family", "patients", "patient", "students", "people", "audience", "followers"]],
  ["pin", ["city", "shehar", "shahar", "jagah", "location", "place", "area", "address", "karachi", "lahore", "islamabad", "dubai", "london", "map", "country", "mulk"]],
  ["calendar", ["saal", "sal", "year", "years", "mahine", "mahina", "month", "months", "hafte", "hafta", "week", "weeks", "din", "days", "day", "date", "tareekh", "appointment", "deadline"]],
  ["briefcase", ["business", "karobar", "kaarobar", "kaam", "job", "office", "company", "career", "work", "startup", "brand", "dukan", "shop"]],
  ["rocket", ["grow", "growth", "barhna", "barhao", "start", "shuru", "launch", "fast", "tez", "success", "kamyabi", "kamiyabi", "viral", "scale"]],
];

/** An icon for these words, or undefined when nothing fits (better none than a wrong one). */
export function iconFor(text: string): IconName | undefined {
  const words = new Set(text.split(/\s+/).map(normalizeToken).filter(Boolean));
  return ICON_WORDS.find(([, list]) => list.some((w) => words.has(w)))?.[0];
}

const MAX_KEYWORD = 22;

/** Where `phrase` is said among `words` (first and last index), or null. */
function saidAt(phrase: string, words: TimedWord[]): { first: number; last: number } | null {
  const want = phrase.split(/\s+/).map(normalizeToken).filter(Boolean);
  if (want.length === 0) return null;
  const tokens = words.map((w) => normalizeToken(w.text));
  for (let i = 0; i + want.length <= tokens.length; i++) {
    if (want.every((w, j) => tokens[i + j] === w)) return { first: i, last: i + want.length - 1 };
  }
  return null;
}

const capital = (text: string) => /^\p{Lu}/u.test(clean(text));

/**
 * A name cut in half ("BnB" of "Air BnB", "San" of "San Francisco"): a keyword that starts with a
 * capital takes the capitalised words right next to it (3 words at most), so it reads whole.
 */
function wholeName(text: string, words: TimedWord[]): { text: string; at_s: number } | null {
  const at = saidAt(text, words);
  if (!at) return null;
  let { first, last } = at;
  if (capital(words[first]!.text)) {
    while (first > 0 && last - first < 2 && capital(words[first - 1]!.text) && !/[.!?]$/.test(words[first - 1]!.text)) first--;
    while (last + 1 < words.length && last - first < 2 && capital(words[last + 1]!.text) && !/[.!?,]$/.test(words[last]!.text)) last++;
  }
  const whole = clean(words.slice(first, last + 1).map((w) => w.text).join(" "));
  return { text: whole.length <= MAX_KEYWORD ? whole : clean(text), at_s: words[first]!.start_s };
}

const clean = (text: string) => text.replace(/[^\p{L}\p{N}%' ]+/gu, " ").replace(/\s+/g, " ").trim();

/** A short keyword said in this part: the director's text, else an emphasis word, else the longest word. */
function keywordFor(beat: Beat, partWords: TimedWord[], emphasis: string[], fallback: boolean): { text: string; at_s: number } | undefined {
  const tries = [
    clean((beat.text ?? "").split("|")[0] ?? ""),
    ...emphasis.map(clean),
  ].filter((t) => t && t.length <= MAX_KEYWORD && t.split(" ").length <= 3);
  for (const text of tries) {
    const found = wholeName(text, partWords);
    if (found) return { text: found.text.toUpperCase(), at_s: found.at_s };
  }
  if (!fallback) return undefined;
  // Nothing better: the longest word said (5 letters or more), so a part without a clip still shows a word.
  const longest = [...partWords]
    .map((w) => ({ w, text: clean(w.text) }))
    .filter((x) => x.text.length >= 5 && x.text.length <= MAX_KEYWORD && !/\d/.test(x.text))
    .sort((a, b) => b.text.length - a.text.length)[0];
  return longest ? { text: longest.text.toUpperCase(), at_s: longest.w.start_s } : undefined;
}

/** A number said in this part (a year, a count, a percent), as written; else undefined. */
function numberFor(partWords: TimedWord[]): { text: string; at_s: number } | undefined {
  for (const w of partWords) {
    const text = w.text.replace(/[^\d%.,]/g, "").replace(/[.,]+$/, "");
    if (/\d/.test(text) && text.length <= 7) return { text, at_s: w.start_s };
  }
  return undefined;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The template parts from the director's (or the script's) timed beats and the caption words.
 * hook → the speaker with a big word; points → a stock search (the admin chooses); cta → the speaker.
 */
export function draftParts(input: { beats: Beat[]; words: TimedWord[]; emphasis: string[]; backups: Record<string, string> }): TemplatePartDraft[] {
  return input.beats.map((beat, i) => {
    // The first part is the hook (the director always opens on it); the ask stays on the speaker.
    const role: TemplatePartDraft["role"] = i === 0 ? "hook" : beat.role === "cta" ? "cta" : "point";
    const partWords = input.words.filter((w) => w.start_s >= beat.start_s - 0.05 && w.start_s < beat.end_s);
    const line = partWords.map((w) => w.text).join(" ").slice(0, 800);
    const search = role === "point" ? ((beat.broll ?? "").split("|")[0]?.trim().slice(0, 120) || null) : null;
    const number = numberFor(partWords);
    const keyword = keywordFor(beat, partWords, input.emphasis, role === "point");
    // The hook's keyword, when it is one word, becomes its big word (like "AIRBNB").
    const giant = number ?? (role === "hook" && keyword && !keyword.text.includes(" ") ? keyword : undefined);
    const icon = iconFor(`${line} ${search ?? ""}`);
    return {
      n: i + 1,
      role,
      start_s: round(beat.start_s),
      end_s: round(beat.end_s),
      line,
      search,
      backup: search ? (input.backups[search]?.slice(0, 120) ?? null) : null,
      ...(icon && role !== "hook" ? { icon } : {}),
      ...(keyword && keyword !== giant ? { keyword } : {}),
      ...(giant ? { giant } : {}),
    };
  });
}

/** When "follow" is first said in the last part (the ask), else undefined. */
export function followAt(words: TimedWord[], askStart_s: number): number | undefined {
  return words.find((w) => w.start_s >= askStart_s - 0.05 && normalizeToken(w.text).startsWith("follow"))?.start_s;
}

/**
 * The parts the template planner draws. `labels`: part number → the media label of its chosen clip
 * or photo (lib/templates.ts planTemplateScenes makes a part without one a design over the face).
 */
export function templatePartsFor(plan: TemplatePlan, labels: Record<number, string>): TemplatePart[] {
  return plan.parts.map((p) => {
    const label = labels[p.n];
    return {
      role: p.role,
      start_s: p.start_s,
      end_s: p.end_s,
      ...(label && p.role === "point" ? { broll: { wide: label, tall: label, extra: label } } : {}),
      ...(p.icon ? { icon: p.icon } : {}),
      ...(p.keyword ? { keyword: p.keyword } : {}),
      ...(p.giant ? { giant: p.giant } : {}),
    };
  });
}

/** The face settings with the preview pictures' storage paths swapped for short signed links (for the page). */
export async function withSignedPreviews(face: FaceSettings, sign: (path: string) => Promise<string | null>): Promise<FaceSettings> {
  return face.previews.length ? { ...face, previews: await signPreviews(face.previews, sign) } : face;
}
