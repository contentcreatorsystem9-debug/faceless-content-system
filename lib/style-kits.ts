import type { CaptionStyleName } from "@/lib/captions";

// Style kits: how a client's videos LOOK, picked from the client's niche (once, when the
// client is made) and changeable by an admin (brands.style_kit). The post's format then
// picks the layout of each video. Nobody picks a style per video by hand.
//
//   niche  → kit    (colours, fonts, caption style, how lively the motion is)
//   format → layout (what is on screen: face, b-roll, face circle, cards)
//
// Pure data, no imports with side effects: used by the edit pipeline, the admin page and
// the Remotion template previews (remotion/StyleTemplate.tsx, npm run style:templates).

export const STYLE_KIT_NAMES = ["professional", "trust", "energetic", "premium"] as const;
export type StyleKitName = (typeof STYLE_KIT_NAMES)[number];

export type StyleKit = {
  /** Shown to admins only. */
  label: string;
  /** Who it suits, shown to admins only. */
  suits: string;
  /** The burned-in caption style (lib/captions.ts CAPTION_STYLES). */
  caption_style: CaptionStyleName;
  /** The word being said, headline accents, the progress bar (#RRGGBB). */
  highlight: string;
  /** Card and tag backgrounds (#RRGGBB). */
  panel: string;
  /** Text on panels (#RRGGBB). */
  panel_text: string;
  /** Headline font (assets/fonts, OFL). */
  headline_font: { family: string; file: string; uppercase: boolean };
  /** How lively the motion is: the spoken word's pop and the page fade (seconds). */
  motion: { pop_scale: number; fade_s: number };
  /** The kind of music bed that fits (admins pick the tracks). */
  music_mood: string;
};

export const STYLE_KITS: Record<StyleKitName, StyleKit> = {
  professional: {
    label: "Professional",
    suits: "Lawyers, consultants, agencies",
    caption_style: "small_box",
    highlight: "#F2B33D",
    panel: "#14213D",
    panel_text: "#FFFFFF",
    headline_font: { family: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf", uppercase: false },
    motion: { pop_scale: 1.05, fade_s: 0.15 },
    music_mood: "calm corporate",
  },
  trust: {
    label: "Trust",
    suits: "Doctors, clinics, health",
    caption_style: "minimal",
    highlight: "#2BB3A3",
    panel: "#FFFFFF",
    panel_text: "#0B3C49",
    headline_font: { family: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf", uppercase: false },
    motion: { pop_scale: 1.04, fade_s: 0.18 },
    music_mood: "soft and warm",
  },
  energetic: {
    label: "Energetic",
    suits: "Coaches, founders, freelancers, business stories",
    caption_style: "big_words",
    highlight: "#FFD400",
    panel: "#111111",
    panel_text: "#FFFFFF",
    headline_font: { family: "Anton", file: "Anton-Regular.ttf", uppercase: true },
    motion: { pop_scale: 1.15, fade_s: 0.08 },
    music_mood: "upbeat",
  },
  premium: {
    label: "Premium",
    suits: "Real estate, luxury",
    caption_style: "minimal",
    highlight: "#E9C46A",
    panel: "#0E0E0E",
    panel_text: "#E9C46A",
    headline_font: { family: "Poppins SemiBold", file: "Poppins-SemiBold.ttf", uppercase: true },
    motion: { pop_scale: 1.03, fade_s: 0.22 },
    music_mood: "cinematic, slow",
  },
};

/** The kit a niche starts with (lib/brand-input.ts NICHE_PRESETS values). Unknown → energetic. */
export const NICHE_STYLE_KIT: Record<string, StyleKitName> = {
  lawyer: "professional",
  consultant: "professional",
  agency: "professional",
  doctor: "trust",
  coach: "energetic",
  founder: "energetic",
  freelancer: "energetic",
  business_story: "energetic",
  real_estate: "premium",
};

export const DEFAULT_STYLE_KIT: StyleKitName = "energetic";

export function isStyleKitName(value: unknown): value is StyleKitName {
  return typeof value === "string" && (STYLE_KIT_NAMES as readonly string[]).includes(value);
}

/** The admin's choice (brands.style_kit) wins; else the niche's kit; else the default. */
export function kitNameForBrand(brand: { niche?: string | null; style_kit?: string | null }): StyleKitName {
  if (isStyleKitName(brand.style_kit)) return brand.style_kit;
  return (brand.niche && NICHE_STYLE_KIT[brand.niche]) || DEFAULT_STYLE_KIT;
}

export function kitForBrand(brand: { niche?: string | null; style_kit?: string | null }): StyleKit {
  return STYLE_KITS[kitNameForBrand(brand)];
}

// ---------------------------------------------------------------------------
// Scenes: how the screen is split at each moment.
// The script decides WHEN (beats), the kit decides WHICH scenes may be used.
// ---------------------------------------------------------------------------

export const SCENE_TYPES = [
  /** The twin, full screen. Always allowed (the safe fallback). */
  "full_face",
  /** The twin plus a numbered point card at the top. */
  "face_card",
  /** B-roll on the top half, the twin on the bottom half, captions on the seam. */
  "split",
  /** B-roll full screen, the twin in a small circle. */
  "broll_circle",
  /** One big number or short fact on the kit's panel colour. */
  "stat",
  /** "Myth" crossed out, then the "Fact". */
  "myth_fact",
  /** Ticks appearing one by one next to short items, over the twin. */
  "checklist",
  /** Two b-roll pictures side by side, BEFORE and AFTER, the twin in a circle. */
  "before_after",
  /** A paper document; one line zooms in and gets highlighted. */
  "document_zoom",
  /** Stars and a short client quote, over the twin. */
  "review_card",
  /** A simple drawn map; a pin drops on the place name. */
  "map_pin",
  /** A question in a speech bubble at the top; the twin answers below. */
  "question",
  /** The twin full screen with a small animated card (photo or icon and words); see Scene.card. */
  "side_card",
  /** Closing card: name, handle, call to action. */
  "end_card",
] as const;
export type SceneType = (typeof SCENE_TYPES)[number];

/** What a part of the script is doing (the script writer tags each beat). */
export const BEAT_ROLES = [
  "hook",
  "point",
  "example",
  "story",
  "stat",
  "myth",
  "steps",
  "compare",
  "proof",
  "document",
  "place",
  "question",
  "cta",
] as const;
export type BeatRole = (typeof BEAT_ROLES)[number];

/** First choice first; the first scene the kit allows (and the beat can fill) wins, else full_face. */
export const SCENES_FOR_ROLE: Record<BeatRole, SceneType[]> = {
  hook: ["full_face"],
  point: ["face_card", "full_face"],
  example: ["split", "broll_circle", "full_face"],
  story: ["broll_circle", "split", "full_face"],
  stat: ["stat", "face_card", "full_face"],
  myth: ["myth_fact", "face_card", "full_face"],
  steps: ["checklist", "face_card", "full_face"],
  compare: ["before_after", "split", "full_face"],
  proof: ["review_card", "face_card", "full_face"],
  document: ["document_zoom", "face_card", "full_face"],
  place: ["map_pin", "broll_circle", "split", "full_face"],
  question: ["question", "face_card", "full_face"],
  cta: ["end_card", "full_face"],
};

/** Scenes each kit may use. Calm kits never use the circle; premium never uses point cards. */
export const KIT_SCENES: Record<StyleKitName, SceneType[]> = {
  professional: ["full_face", "face_card", "split", "stat", "myth_fact", "checklist", "document_zoom", "review_card", "question", "side_card", "end_card"],
  trust: ["full_face", "face_card", "split", "stat", "myth_fact", "checklist", "before_after", "review_card", "question", "side_card", "end_card"],
  energetic: [...SCENE_TYPES],
  premium: ["full_face", "split", "broll_circle", "stat", "before_after", "review_card", "map_pin", "side_card", "end_card"],
};

/** The small tag at the top of every video, by niche. */
export const NICHE_TAG: Record<string, string> = {
  lawyer: "LEGAL TIP",
  consultant: "BUSINESS TIP",
  agency: "MARKETING TIP",
  doctor: "HEALTH TIP",
  coach: "COACHING",
  founder: "FOUNDER NOTES",
  freelancer: "FREELANCE TIP",
  business_story: "REAL STORY",
  real_estate: "PROPERTY",
};

export function tagForNiche(niche: string | null | undefined): string {
  return (niche && NICHE_TAG[niche]) || "QUICK TIP";
}

/** A slow zoom-in on every other face shot, so a long talking shot never feels still. */
// Off for every kit since 2 Dec 2026 (owner: the speaker must not keep zooming).
export const KIT_PUNCH_IN: Record<StyleKitName, boolean> = { professional: false, trust: false, energetic: false, premium: false };

export type Beat = {
  role: BeatRole;
  start_s: number;
  end_s: number;
  /**
   * On-screen text. Parts are split by "|": stat "7 days|from listing to sold", myth "myth|fact",
   * steps "a|b|c", compare "before label|after label", proof "quote|who said it",
   * document "document title|the line to highlight", place "area|detail", question "the question".
   */
  text?: string;
  /** What b-roll to show (search words); compare uses "before words|after words". */
  broll?: string;
  /** The director's wish for a split screen: a card look, or "none". Unset = the editor chooses. */
  look?: SplitLook | "none";
  /** People named in this part (name card). */
  names?: string[];
  /** Steps of the story so far (timeline card). */
  timeline?: string[];
  /** The words of this part speak of progress (progressIn). */
  progress?: { percent: number | null };
};

export type CardStyle = "corner" | "lower" | "list" | "progress" | "names" | "timeline";
/** At most this many progress bars in one video. */
export const MAX_PROGRESS_CARDS = 2;
const PROGRESS_WORDS =
  /%|\b(percent|fisad|fisaad|progress|taraqqi|tarraqi|tarakki|growth|grow|grows|growing|barh|barha|barhta|barhti|barhne|izafa|level|mukammal|complete|aadha|half|target|goal)\b/i;

/** Does this spoken line talk about progress? `percent` only when it says one. */
export function progressIn(line: string): { percent: number | null } | null {
  if (!PROGRESS_WORDS.test(line)) return null;
  const said = line.match(/(\d{1,3})\s*(%|percent|fisad|fisaad)/i);
  const percent = said ? Number(said[1]) : null;
  return { percent: percent !== null && percent <= 100 ? percent : null };
}
/** The looks of the optional card over the picture of a split screen. */
export const SPLIT_LOOKS = ["glass", "banner", "marker", "sticker"] as const;
export type SplitLook = (typeof SPLIT_LOOKS)[number];
/** The calm kit keeps to the two quiet looks. */
const CALM_LOOKS: readonly SplitLook[] = ["glass", "banner"];
export type Scene = {
  type: SceneType;
  start_s: number;
  end_s: number;
  text?: string;
  broll?: string;
  /** side_card only: which of the three card looks. */
  card?: CardStyle;
  /** side_card only: the b-roll label whose photo the card shows. */
  photo?: string;
  /** progress card only: the percent the script said. */
  percent?: number;
  /** split only: shows a photo (the team asked for one). */
  still?: boolean;
  /** names / timeline card: what it lists. */
  items?: string[];
  /** split only: a card with the part's words over the picture, in this look. Often none. */
  look?: SplitLook;
  punch_in: boolean;
};

/** Scenes that show stock b-roll (need a clip for each `broll` part). */
export const BROLL_SCENES: readonly SceneType[] = ["split", "broll_circle", "before_after"];
const NEEDS_TEXT: readonly SceneType[] = ["face_card", "stat", "myth_fact", "checklist", "before_after", "review_card", "document_zoom", "map_pin", "question"];

/** before_after needs two b-roll searches ("a|b"); the other b-roll scenes need one. */
function hasBroll(type: SceneType, broll: string | undefined): boolean {
  if (!BROLL_SCENES.includes(type)) return true;
  const parts = (broll ?? "").split("|").map((p) => p.trim()).filter(Boolean);
  return type === "before_after" ? parts.length >= 2 : parts.length >= 1;
}

/** Scenes where the speaker is seen full screen (cards and bubbles sit on top). */
export const FACE_SCENES: readonly SceneType[] = ["full_face", "face_card", "checklist", "myth_fact", "review_card", "question", "side_card"];
/** Roles whose own design sits over the face. */
const OVERLAY_FOR_ROLE: Partial<Record<BeatRole, SceneType>> = { question: "question", myth: "myth_fact", steps: "checklist", proof: "review_card" };
/** Roles that read best as a card over the face rather than as footage. */
const CARD_ROLES: readonly BeatRole[] = ["point", "question", "myth", "steps", "proof"];
/** Roles with their own full-screen design. */
const DESIGN_FOR_ROLE: Partial<Record<BeatRole, SceneType>> = { compare: "before_after", document: "document_zoom", place: "map_pin" };
/** Numbered point cards in one video; more of them looked all the same. */
export const MAX_POINT_CARDS = 2;
/** The owner wants the split screen two or three times in a video. */
export const SPLITS = { min: 2, max: 3 } as const;
/** Besides the opening, this many parts show the speaker with nothing on top. */
const CLEAN_FACE_SHOTS = 1;

export type PlanOptions = {
  /** b-roll searches that found no video. */
  videoMissing?: (label: string) => boolean;
  /** b-roll searches that found a photo instead. */
  hasPhoto?: (label: string) => boolean;
  /** Any number from the video's id, so two videos do not start with the same card style. */
  seed?: number;
};

/**
 * Script beats → the scenes of one video, using only what the kit allows. Pure.
 * The AI says what each part is about; this code sets the rhythm (2 Dec 2026), so every script
 * gets the same lively edit:
 *  - it opens on the face and closes on the end card; at least one more part is the face alone;
 *  - a part with a number gets the big number;
 *  - face and picture take turns: never two parts in a row without the speaker (full screen, or
 *    the lower half of a split screen), also before a big number;
 *  - SPLITS split screens when the script has the parts for it;
 *  - a related VIDEO first. Without one: a split screen with a moving photo, or else a small
 *    animated card over the face (corner, lower or tick list; never a plain full-screen card);
 *  - at most MAX_POINT_CARDS point cards, and never the same designed scene twice in a row.
 * The rhythm is decided as if every video were found, so a missing clip changes only its own part.
 */
/** The rhythm rules count per video (so many split screens, one name card): a long video is planned in stretches. */
const LONG_VIDEO_S = 70;
const STRETCH_S = 45;

export function planScenes(beats: Beat[], kit: StyleKitName, options: PlanOptions = {}): Scene[] {
  const from = beats[0]?.start_s ?? 0;
  if ((beats.at(-1)?.end_s ?? 0) - from <= LONG_VIDEO_S) return planStretch(beats, kit, options);
  const stretches: Beat[][] = [];
  for (const beat of beats) {
    const current = stretches.at(-1);
    if (!current || beat.end_s - current[0]!.start_s > STRETCH_S) stretches.push([beat]);
    else current.push(beat);
  }
  // A short tail joins the stretch before it, so the end card is not planned on its own.
  if (stretches.length > 1 && stretches.at(-1)!.length < 3) {
    const tail = stretches.pop()!;
    stretches.at(-1)!.push(...tail);
  }
  return stretches.flatMap((stretch, i) => planStretch(stretch, kit, { ...options, seed: (options.seed ?? 0) + i }));
}

function planStretch(beats: Beat[], kit: StyleKitName, options: PlanOptions): Scene[] {
  const videoMissing = options.videoMissing ?? (() => false);
  const hasPhoto = options.hasPhoto ?? (() => false);
  const seed = options.seed ?? 0;
  const allowed = KIT_SCENES[kit];
  let previous: SceneType | null = null;
  let lastFootage: SceneType | null = null;
  let cards = 0;
  let splits = 0;
  let bars = 0;
  // One name card and one timeline per video.
  let named = false;
  let timelined = false;
  const wantsList = (beat: Beat) => (!named && Boolean(beat.names?.length)) || (!timelined && (beat.timeline?.length ?? 0) >= 2);

  const choose = (beat: Beat, i: number): SceneType => {
    if (i === 0) return "full_face";
    const can = (t: SceneType | undefined): t is SceneType =>
      t !== undefined && t !== previous && allowed.includes(t) && hasBroll(t, beat.broll) && (!NEEDS_TEXT.includes(t) || Boolean(beat.text?.trim()));
    if (beat.role === "cta") return allowed.includes("end_card") ? "end_card" : "full_face";
    if (beat.role === "stat" && can("stat")) return "stat";

    const overlay = [OVERLAY_FOR_ROLE[beat.role], cards < MAX_POINT_CARDS ? ("face_card" as const) : undefined].find(can);
    const design = [DESIGN_FOR_ROLE[beat.role]].find(can);
    const order: SceneType[] = beat.role === "story" ? ["broll_circle", "split"] : ["split", "broll_circle"];
    const choices = beat.broll?.trim() ? order.filter((t) => allowed.includes(t) && t !== previous && (t !== "split" || splits < SPLITS.max)) : [];
    const footage = choices.find((t) => t !== lastFootage) ?? choices[0];

    const split = choices.includes("split") ? ("split" as const) : undefined;
    // The wanted split screens come first: a split shows the speaker too, so it fits anywhere.
    // (A run with mostly "point" parts once ended with no split and no footage at all.)
    if (split && splits < SPLITS.min) return split;
    // People named, or the story so far: their card over the face.
    if (wantsList(beat) && allowed.includes("side_card")) return "side_card";
    // Then a line about progress gets its bar (a card over the face).
    if (beat.progress && bars < MAX_PROGRESS_CARDS && allowed.includes("side_card") && previous !== "side_card") return "side_card";
    const hiddenBefore = previous !== null && !FACE_SCENES.includes(previous) && previous !== "split";
    if (hiddenBefore || beats[i + 1]?.role === "stat") return overlay ?? split ?? "full_face";
    if (previous === "full_face" && CARD_ROLES.includes(beat.role) && overlay) return overlay;
    const picture = design ?? footage;
    // No picture for this part: its own card when it has one, else the small card (never two running).
    return picture ?? overlay ?? (previous === "side_card" ? "full_face" : "side_card");
  };

  const labelsOf = (beat: Beat) => (beat.broll ?? "").split("|").map((p) => p.trim()).filter(Boolean);
  let withPhoto = 0;
  let without = 0;
  /** The card of a part: with a photo it is the corner or lower card; without, those or the tick list. */
  const sideCard = (labels: string[]): Pick<Scene, "type" | "card" | "photo"> => {
    const photo = labels.find(hasPhoto);
    const style = photo
      ? (["corner", "lower"] as const)[(seed + withPhoto++) % 2]!
      : (["list", "corner", "lower"] as const)[(seed + without++) % 3]!;
    return { type: "side_card", card: style, ...(photo && style !== "list" ? { photo } : {}) };
  };

  const planned = beats.map((beat, i) => {
    const wanted = choose(beat, i);
    if (wanted === "split") splits++;
    if (BROLL_SCENES.includes(wanted)) lastFootage = wanted;
    if (wanted === "face_card") cards++;
    previous = wanted;

    const labels = labelsOf(beat);
    let shown: Pick<Scene, "type" | "card" | "photo" | "percent" | "items"> = { type: wanted };
    if (BROLL_SCENES.includes(wanted)) {
      const needed = wanted === "before_after" ? labels.slice(0, 2) : labels.slice(0, 1);
      // No video: a split screen can hold a photo; anything else becomes a card over the face.
      if (needed.some(videoMissing) && !(wanted === "split" && hasPhoto(needed[0]!))) shown = sideCard(labels);
    } else if (wanted === "side_card" && !named && beat.names?.length) {
      named = true;
      shown = { type: "side_card", card: "names", items: beat.names.slice(0, 3) };
    } else if (wanted === "side_card" && !timelined && (beat.timeline?.length ?? 0) >= 2) {
      timelined = true;
      shown = { type: "side_card", card: "timeline", items: beat.timeline!.slice(0, 4) };
    } else if (wanted === "side_card" && beat.progress && bars < MAX_PROGRESS_CARDS) {
      bars++;
      shown = { type: "side_card", card: "progress", ...(beat.progress.percent !== null ? { percent: beat.progress.percent } : {}) };
    } else if (wanted === "side_card") {
      shown = sideCard(labels);
    }
    return { beat, ...shown };
  });

  // At least one more part where the speaker is alone on screen.
  const alone = planned.filter((p, i) => i > 0 && p.type === "full_face").length;
  if (alone < CLEAN_FACE_SHOTS) {
    // Only in a video with more than two cards (a point card gives way first): short videos keep theirs.
    const spares = planned.filter((p, i) => i > 0 && (p.type === "side_card" || p.type === "face_card"));
    const special = ["progress", "names", "timeline"];
    const spare = spares.findLast((p) => p.type === "face_card") ?? spares.findLast((p) => !special.includes(p.card ?? ""));
    if (spares.length > 2 && spare) Object.assign(spare, { type: "full_face", card: undefined, photo: undefined });
  }

  return capLong(finish());

  function finish(): Scene[] {
  let faceShots = 0;
  let splitShots = 0;
  let lastLook: SplitLook | undefined;
  const looks: readonly SplitLook[] = kit === "trust" ? CALM_LOOKS : SPLIT_LOOKS;
  /** A card is optional: the director decides; without one, every other split of the video. */
  const splitLook = (beat: Beat): SplitLook | undefined => {
    const turn = seed + splitShots++;
    if (!beat.text?.trim() || beat.look === "none" || (beat.look === undefined && turn % 2 !== 0)) return undefined;
    let look = beat.look && looks.includes(beat.look) ? beat.look : looks[turn % looks.length]!;
    // Never the same look twice running.
    if (look === lastLook) look = looks[(looks.indexOf(look) + 1) % looks.length]!;
    lastLook = look;
    return look;
  };
  return planned.map(({ beat, type, card, photo, percent, items }) => {
    const look = type === "split" ? splitLook(beat) : undefined;
    const face = type === "full_face" || type === "face_card";
    const punch_in = face && KIT_PUNCH_IN[kit] && faceShots++ % 2 === 1;
    return {
      type,
      start_s: beat.start_s,
      end_s: beat.end_s,
      // A number that became a point card ("4|ghante") reads as words there.
      ...(beat.text ? { text: type === "face_card" ? beat.text.split("|").join(" ") : beat.text } : {}),
      ...(beat.broll ? { broll: beat.broll } : {}),
      ...(card ? { card } : {}),
      ...(photo ? { photo } : {}),
      ...(percent !== undefined ? { percent } : {}),
      ...(items ? { items } : {}),
      ...(look ? { look } : {}),
      punch_in,
    };
  });
  }
}

/** The longest a scene stays before the speaker comes back (seconds). */
export const MAX_SCENE_S: Partial<Record<SceneType, number>> = { stat: 3.6, split: 6, broll_circle: 6, before_after: 6 };
const MIN_REST_S = 1.5;

/**
 * A number or a clip that would stay far past its own sentence ("3 guests" sat there while the
 * story moved on) hands the rest of its part back to the speaker.
 */
function capLong(scenes: Scene[]): Scene[] {
  return scenes.flatMap((scene) => {
    const max = MAX_SCENE_S[scene.type];
    if (!max || scene.end_s - scene.start_s < max + MIN_REST_S) return [scene];
    const cut = Math.round((scene.start_s + max) * 1000) / 1000;
    return [{ ...scene, end_s: cut }, { type: "full_face" as const, start_s: cut, end_s: scene.end_s, punch_in: false }];
  });
}

// ---------------------------------------------------------------------------
// Layouts (posts.format): how the script writer mixes the beats
// ---------------------------------------------------------------------------

export type VideoLayout = {
  label: string;
  /** Plain words for admins. */
  mix: string;
  /** Most b-roll cover allowed (the editor's own limit is in lib/qa/config.ts BROLL). */
  broll: "light" | "heavy";
};

export const VIDEO_LAYOUTS: Record<"talking" | "story", VideoLayout> = {
  talking: { label: "Talking", mix: "mostly the face, point cards and one or two split-screen examples", broll: "light" },
  story: { label: "Story", mix: "more b-roll: split screen and, where the style allows, the face in a circle", broll: "heavy" },
};

export function layoutForFormat(format: string | null | undefined): VideoLayout {
  return format === "story" ? VIDEO_LAYOUTS.story : VIDEO_LAYOUTS.talking;
}

// ---------------------------------------------------------------------------
// Small on-screen text rules (2 Dec 2026, from the first real-looking edit). Pure, so tested.
// ---------------------------------------------------------------------------

/** The big hook text stays on screen this long, then the name tag takes its place. */
export const HEADLINE_S = 2.4;
const HEADLINE_MAX_WORDS = 7;

/** A long hook is cut for the big text (it covered the speaker's face); captions say the rest. */
export function headlineText(hook: string): string {
  const words = hook.trim().split(/\s+/);
  return words.length <= HEADLINE_MAX_WORDS ? words.join(" ") : `${words.slice(0, HEADLINE_MAX_WORDS).join(" ")}…`;
}

/**
 * The big number of a stat scene while it counts up (progress 0 to 1). Only counts of things
 * count up: a year ("2007") showed 1625, then 1911, so years appear as they are.
 */
export function statShown(value: string, progress: number): string {
  const m = value.match(/^(\d+)(.*)$/);
  if (!m || /^(19|20)\d{2}$/.test(m[1]!)) return value;
  return `${Math.round(Number(m[1]) * Math.min(1, Math.max(0, progress)))}${m[2]}`;
}

/** How far the spoken word grows: long words grow less, or they run into the next word. */
export function popScale(base: number, letters: number): number {
  return 1 + (base - 1) * Math.min(1, 4 / Math.max(1, letters));
}
