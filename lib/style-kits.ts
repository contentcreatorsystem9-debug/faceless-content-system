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
  professional: ["full_face", "face_card", "split", "stat", "myth_fact", "checklist", "document_zoom", "review_card", "question", "end_card"],
  trust: ["full_face", "face_card", "split", "stat", "myth_fact", "checklist", "before_after", "review_card", "question", "end_card"],
  energetic: [...SCENE_TYPES],
  premium: ["full_face", "split", "broll_circle", "stat", "before_after", "review_card", "map_pin", "end_card"],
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
export const KIT_PUNCH_IN: Record<StyleKitName, boolean> = { professional: true, trust: false, energetic: true, premium: true };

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
};

export type Scene = { type: SceneType; start_s: number; end_s: number; text?: string; broll?: string; punch_in: boolean };

/** Scenes that show stock b-roll (need a clip for each `broll` part). */
export const BROLL_SCENES: readonly SceneType[] = ["split", "broll_circle", "before_after"];
const NEEDS_TEXT: readonly SceneType[] = ["face_card", "stat", "myth_fact", "checklist", "before_after", "review_card", "document_zoom", "map_pin", "question"];

/** before_after needs two b-roll searches ("a|b"); the other b-roll scenes need one. */
function hasBroll(type: SceneType, broll: string | undefined): boolean {
  if (!BROLL_SCENES.includes(type)) return true;
  const parts = (broll ?? "").split("|").map((p) => p.trim()).filter(Boolean);
  return type === "before_after" ? parts.length >= 2 : parts.length >= 1;
}

/** Script beats → the scenes of one video, using only what the kit allows. Pure. */
export function planScenes(beats: Beat[], kit: StyleKitName): Scene[] {
  const allowed = KIT_SCENES[kit];
  let faceShots = 0;
  return beats.map((beat) => {
    const type =
      SCENES_FOR_ROLE[beat.role].find(
        (t) => allowed.includes(t) && hasBroll(t, beat.broll) && (!NEEDS_TEXT.includes(t) || Boolean(beat.text?.trim())),
      ) ?? "full_face";
    const face = type === "full_face" || type === "face_card";
    const punch_in = face && KIT_PUNCH_IN[kit] && faceShots++ % 2 === 1;
    return {
      type,
      start_s: beat.start_s,
      end_s: beat.end_s,
      ...(beat.text ? { text: beat.text } : {}),
      ...(beat.broll ? { broll: beat.broll } : {}),
      punch_in,
    };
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
