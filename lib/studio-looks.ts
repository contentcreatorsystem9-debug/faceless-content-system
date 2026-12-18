import { z } from "zod";
import { normalizeToken } from "@/lib/captions";

// Studio Pop looks (owner, 18 Dec 2026: "har bar kuch new", but "alag lagne ka matlab ye na ho k video
// simple ho jaye"). Every block has several looks, each as rich as the others: how the reel cards come,
// how the big word lands, which helix runs up the body, the cuts between parts, the camera, the
// texture behind the speaker and the letters. One set is chosen per video from:
//  - the script's mood (Claude says it, else the words: story / tips / sales / emotional),
//  - how fast the speaker talks (pace),
//  - what the brand's last videos used (the newest ones count most; a look is not used again soon),
//  - and the video id (the same video always gets the same looks: a re-edit keeps them).
// Pure: no I/O. The chosen set is saved in the template plan (studio.looks).

export const STUDIO_MOODS = ["story", "tips", "sales", "emotional"] as const;
export type StudioMood = (typeof STUDIO_MOODS)[number];
export const STUDIO_PACES = ["slow", "normal", "fast"] as const;
export type StudioPace = (typeof STUDIO_PACES)[number];

/**
 * Reel cards (3 or 4 pictures). Owner's rule (17 Dec 2026, again 18 Dec): 3–4 cards always go ROUND
 * the head, then settle. So only the round looks are ever chosen: orbit (once round the head), wheel
 * (a carousel), halo (a tilted ring, the other way round), spiral (out from behind the head, widening).
 * They pass behind the head, so they need the cut-out speaker; without it the cards spin on the spot.
 * edges / stack / fan were chosen on 18 Dec for a few hours and broke the rule: they stay readable on
 * saved videos only, and are drawn as orbit (see `roundCards`).
 */
export const CARD_LOOKS = ["orbit", "wheel", "halo", "spiral", "edges", "stack", "fan"] as const;
export const ROUND_CARDS = ["orbit", "wheel", "halo", "spiral"] as const;
export type RoundCardLook = (typeof ROUND_CARDS)[number];
/** The round look a saved card look is drawn with (an old straight one becomes orbit). */
export function roundCards(look: CardLook): RoundCardLook {
  return (ROUND_CARDS as readonly string[]).includes(look) ? (look as RoundCardLook) : "orbit";
}
/** How a big word lands. extrude = a thick 3D word that turns into place. */
export const WORD_LOOKS = ["rise", "drop", "stamp", "flap", "extrude"] as const;
/** The red line over the speaker (one of them in every video). */
export const HELIX_LOOKS = ["dna", "ribbon", "saturn", "lightning", "comet"] as const;
/** The cuts between parts. */
export const CUT_LOOKS = ["whip", "flash", "pixel", "ink", "tear", "glitch", "wipe", "leak"] as const;
/** The camera. drift and focus move the background apart from the speaker: they need the cut-out. */
export const CAMERA_LOOKS = ["push", "zoomblur", "drift", "focus"] as const;
/** A texture over the plain backgrounds (not over a photo, a room or a pattern the client chose). */
export const TEXTURE_LOOKS = ["clean", "grain", "grid", "dots", "mesh"] as const;
/** The big words' letters (fonts already in assets/fonts). */
export const FONT_LOOKS = ["archivo", "anton", "barlow"] as const;

export type CardLook = (typeof CARD_LOOKS)[number];
export type WordLook = (typeof WORD_LOOKS)[number];
export type HelixLook = (typeof HELIX_LOOKS)[number];
export type CutLook = (typeof CUT_LOOKS)[number];
export type CameraLook = (typeof CAMERA_LOOKS)[number];
export type TextureLook = (typeof TEXTURE_LOOKS)[number];
export type FontLook = (typeof FONT_LOOKS)[number];

export const studioLooksSchema = z.object({
  mood: z.enum(STUDIO_MOODS),
  pace: z.enum(STUDIO_PACES),
  cards: z.enum(CARD_LOOKS),
  /** Big words take turns between these two. */
  words: z.array(z.enum(WORD_LOOKS)).min(1).max(2),
  helix: z.enum(HELIX_LOOKS),
  /** The cuts take turns between these three. */
  cuts: z.array(z.enum(CUT_LOOKS)).min(1).max(3),
  camera: z.enum(CAMERA_LOOKS),
  texture: z.enum(TEXTURE_LOOKS),
  fonts: z.enum(FONT_LOOKS),
});
export type StudioLooks = z.infer<typeof studioLooksSchema>;

/** The look of Studio Pop before 18 Dec 2026 (a video with no saved looks keeps it). */
export const CLASSIC_LOOKS: StudioLooks = {
  mood: "tips",
  pace: "normal",
  cards: "orbit",
  words: ["rise"],
  helix: "dna",
  cuts: ["whip"],
  camera: "push",
  texture: "clean",
  fonts: "archivo",
};

/**
 * Each mood's looks, best first. Every list holds only full looks (none is a plain fallback): the
 * mood changes the order, never how much happens.
 */
const PREFS: Record<StudioMood, { cards: CardLook[]; words: WordLook[]; helix: HelixLook[]; cuts: CutLook[]; camera: CameraLook[]; texture: TextureLook[]; fonts: FontLook[] }> = {
  story: {
    cards: ["spiral", "orbit", "halo", "wheel"],
    words: ["rise", "flap", "drop", "extrude"],
    helix: ["comet", "ribbon", "dna", "saturn"],
    cuts: ["leak", "flash", "wipe", "ink", "whip"],
    camera: ["drift", "focus", "push"],
    texture: ["mesh", "grain", "dots"],
    fonts: ["barlow", "archivo", "anton"],
  },
  tips: {
    cards: ["orbit", "wheel", "halo", "spiral"],
    words: ["drop", "rise", "flap", "extrude", "stamp"],
    helix: ["dna", "saturn", "ribbon", "comet", "lightning"],
    cuts: ["whip", "wipe", "pixel", "flash", "ink", "tear"],
    camera: ["push", "zoomblur", "drift"],
    texture: ["grid", "dots", "clean", "grain"],
    fonts: ["archivo", "anton"],
  },
  sales: {
    cards: ["wheel", "halo", "orbit", "spiral"],
    words: ["stamp", "extrude", "drop", "flap"],
    helix: ["lightning", "dna", "saturn", "ribbon"],
    cuts: ["whip", "glitch", "pixel", "wipe", "tear"],
    camera: ["zoomblur", "push", "focus"],
    texture: ["dots", "grid", "mesh"],
    fonts: ["anton", "archivo", "barlow"],
  },
  emotional: {
    cards: ["halo", "orbit", "spiral", "wheel"],
    words: ["rise", "drop", "extrude"],
    helix: ["ribbon", "comet", "saturn", "dna"],
    cuts: ["leak", "flash", "ink", "wipe"],
    camera: ["focus", "drift", "push"],
    texture: ["grain", "mesh", "clean"],
    fonts: ["barlow", "anton"],
  },
};

/** Words that give a script's mood away (Roman Urdu and English). The most hits wins; none = tips. */
const MOOD_WORDS: Record<Exclude<StudioMood, "tips">, string[]> = {
  story: ["kahani", "story", "ek din", "saal pehle", "shuru", "tha", "thi", "gaya", "gayi", "phir", "jab", "once", "started", "founded"],
  sales: ["offer", "discount", "sale", "order", "dm", "price", "qeemat", "kharido", "buy", "book", "booking", "free", "limited", "aaj hi", "abhi", "link", "rupay", "percent"],
  emotional: ["dil", "dard", "maa", "ammi", "abbu", "khwab", "aansu", "dukh", "pyar", "mohabbat", "zindagi", "umeed", "akela", "darr", "feel", "heart", "dream", "pain", "love"],
};

/** The script's mood from its words (when Claude did not say). */
export function guessMood(lines: string[]): StudioMood {
  const text = ` ${lines.join(" ").split(/\s+/).map(normalizeToken).filter(Boolean).join(" ")} `;
  let best: StudioMood = "tips";
  let most = 1; // two hits at least, else tips
  for (const mood of ["story", "sales", "emotional"] as const) {
    const hits = MOOD_WORDS[mood].reduce((n, w) => n + (text.split(` ${w} `).length - 1), 0);
    if (hits > most) {
      best = mood;
      most = hits;
    }
  }
  return best;
}

/** How fast the speaker talks: words a second over the time they speak. */
export function paceOf(words: { start_s: number; end_s: number }[]): StudioPace {
  if (words.length < 6) return "normal";
  const span = words.at(-1)!.end_s - words[0]!.start_s;
  if (span <= 0) return "normal";
  const wps = words.length / span;
  return wps < 2.1 ? "slow" : wps > 3.1 ? "fast" : "normal";
}

/** How long moves take at this pace (1 = as designed). */
export function tempoOf(pace: StudioPace): number {
  return pace === "slow" ? 1.15 : pace === "fast" ? 0.85 : 1;
}

/** A number in [0, 1) from a string (the same string always gives the same number). */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * The looks of one video. `recent` = the brand's last videos' looks, newest first (at most 5 count).
 * A look the newest video used weighs most against being chosen again; the mood's order and a small
 * per-video shake break the ties. Without the cut-out the looks that pass behind the head are left out.
 */
export function pickLooks(input: { seed: string; mood: StudioMood; pace: StudioPace; recent: StudioLooks[]; cutout: boolean }): StudioLooks {
  const prefs = PREFS[input.mood];
  const recent = input.recent.slice(0, 5);
  const choose = <T extends string>(family: string, options: T[], used: (l: StudioLooks) => readonly string[], count: number): T[] => {
    const scored = options.map((option, i) => {
      const penalty = recent.reduce((sum, l, k) => sum + (used(l).includes(option) ? 6 / (k + 1) : 0), 0);
      return { option, score: i + penalty + hash01(`${input.seed}:${family}:${option}`) * 0.9 };
    });
    return scored.sort((a, b) => a.score - b.score).slice(0, count).map((s) => s.option);
  };
  // Every card look is round; without the cut-out the layout spins them on the spot instead.
  const cards = prefs.cards;
  const camera = prefs.camera.filter((c) => input.cutout || (c !== "drift" && c !== "focus"));
  // The pace moves the cuts: a slow speaker gets the soft ones first, a fast one the sharp ones.
  const soft: CutLook[] = ["leak", "flash", "ink"];
  const sharp: CutLook[] = ["whip", "glitch", "pixel"];
  const cuts = [...prefs.cuts].sort((a, b) => {
    const rank = (c: CutLook) => (input.pace === "slow" ? (soft.includes(c) ? -1 : 0) : input.pace === "fast" ? (sharp.includes(c) ? -1 : 0) : 0);
    return rank(a) - rank(b);
  });
  return {
    mood: input.mood,
    pace: input.pace,
    cards: choose("cards", cards, (l) => [l.cards], 1)[0]!,
    words: choose("words", prefs.words, (l) => l.words, 2),
    helix: choose("helix", prefs.helix, (l) => [l.helix], 1)[0]!,
    cuts: choose("cuts", cuts, (l) => l.cuts, 3),
    camera: choose("camera", camera, (l) => [l.camera], 1)[0]!,
    texture: choose("texture", prefs.texture, (l) => [l.texture], 1)[0]!,
    fonts: choose("fonts", prefs.fonts, (l) => [l.fonts], 1)[0]!,
  };
}

/** The looks saved on older videos (anything unreadable is skipped). */
export function readLooks(values: unknown[]): StudioLooks[] {
  return values.flatMap((v) => {
    const parsed = studioLooksSchema.safeParse(v);
    return parsed.success ? [parsed.data] : [];
  });
}
