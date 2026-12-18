// The shape of every answer we ask Claude for. Claude's JSON is checked
// against these before we use it, in real mode and in mock mode.
import { z } from "zod";
import { sceneChangeSchema } from "@/lib/scene-revision";
import { STUDIO_BLOCKS, STUDIO_CARDS } from "@/lib/studio-blocks";
import { BEAT_ROLES, SCENE_TYPES, SPLIT_LOOKS } from "@/lib/style-kits";

export const pillarSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().min(10).max(300),
});

export const brandProfileOutput = z.object({
  profile_md: z.string().trim().min(200).max(8000),
  pillars: z.array(pillarSchema).min(4).max(6),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const postFormat = z.enum(["talking", "story"]);

export const planInput = z.object({
  /** The exact dates to plan, already chosen by our code from posting days and posts per week. */
  slots: z.array(isoDate).min(1).max(60),
  pillars: z.array(z.string()).min(1),
  notes: z.string().optional(),
});

export const planOutput = z.object({
  posts: z
    .array(
      z.object({
        date: isoDate,
        pillar: z.string().min(1),
        title: z.string().trim().min(3).max(120),
        hook: z.string().trim().min(3).max(200),
        format: postFormat,
      }),
    )
    .min(1)
    .max(60),
});

export const scriptInput = z.object({
  title: z.string(),
  hook: z.string(),
  pillar: z.string(),
  format: postFormat,
  max_seconds: z.number().positive(),
  words_per_second: z.number().positive(),
});

export const captionsSchema = z.object({
  instagram: z.string().min(1).max(2200),
  tiktok: z.string().min(1).max(2200),
  linkedin: z.string().min(1).max(3000),
  x: z.string().min(1).max(280),
});

export const scriptOutput = z.object({
  hook: z.string().trim().min(1),
  body: z.string().trim().min(1),
  cta: z.string().trim().min(1),
  /** hook + body + cta, as the viewer reads it in captions. */
  display_text: z.string().trim().min(1),
  captions: captionsSchema,
  hashtags: z.array(z.string().regex(/^#\S+$/)).min(3).max(15),
  broll_keywords: z.array(z.string().min(1)).max(10),
  edit_plan: z.object({
    broll_moments: z.array(z.object({ at_words: z.string().min(1), keyword: z.string().min(1) })).max(10),
    emphasis_words: z.array(z.string().min(1)).max(15),
    /**
     * The script's parts in order, each tagged with what it does (lib/style-kits.ts BEAT_ROLES);
     * the editor picks a scene for each one from the brand's style kit. Scripts written before
     * scenes have none (an older row parses as []); the editor then makes a plain edit.
     */
    beats: z
      .array(
        z.object({
          role: z.enum(BEAT_ROLES),
          /** The first 2 to 5 words of this part, exactly as in display_text. */
          at_words: z.string().trim().min(1).max(80),
          /** On-screen text, parts split by "|" (see prompts/script.md). "" = none. */
          text: z.string().max(200),
          /** Stock-footage search words; "before|after" for compare. "" = none. */
          broll: z.string().max(100),
        }),
      )
      .max(12)
      .default([]),
  }),
});

export const scriptQaInput = z.object({
  script: scriptOutput.pick({ hook: true, body: true, cta: true, display_text: true }),
  max_seconds: z.number().positive(),
});

export const scriptQaOutput = z.object({
  hook_ok: z.boolean(),
  cta_matches_offers: z.boolean(),
  no_made_up_facts: z.boolean(),
  risky_claims_softened: z.boolean(),
  language_matches: z.boolean(),
  platform_safe: z.boolean(),
  voice_score: z.number().int().min(1).max(10),
  issues: z.array(z.object({ code: z.string().min(1), detail: z.string().min(1) })),
});

export const scriptRewriteInput = z.object({
  script: scriptOutput,
  issues: z.array(z.object({ code: z.string(), detail: z.string() })).min(1),
  max_seconds: z.number().positive(),
  words_per_second: z.number().positive(),
});

export const pronunciationInput = z.object({
  words: z.array(z.string().min(1)).min(1).max(50),
});

export const pronunciationOutput = z.object({
  suggestions: z.array(z.object({ written: z.string().min(1), say_as: z.string().min(1) })),
});

/**
 * Gate 3 key-term check (p5-a2): a key term the speech-to-text heard differently. Claude (FAST)
 * decides whether it is the same sound (a spelling variant, common in Roman Urdu / Hinglish) or a
 * real mispronunciation, and suggests a respelling for the voice when it is wrong.
 */
/**
 * Client emails (1 Dec 2026): one short, warm sentence for this client, written by FAST, set above
 * the message. A nice extra only: when it fails, the email goes without it.
 */
export const emailLineInput = z.object({
  client_name: z.string().min(1),
  subject: z.string().min(1),
  message: z.array(z.string()),
});

export const emailLineOutput = z.object({
  line: z.string().min(1).max(240),
});

export type EmailLineOutput = z.infer<typeof emailLineOutput>;

/** Gate 3: the script's words in Urdu or Hindi letters, so they can be compared with what was heard. */
export const nativeScriptInput = z.object({
  script: z.enum(["arabic", "devanagari"]),
  items: z.array(z.string().min(1)).min(1).max(900),
});

export const nativeScriptOutput = z.object({ items: z.array(z.string()).max(900) });

/** Upload & Edit: words heard in Urdu / Hindi letters, to be written in Roman letters for captions. */
export const romanWordsInput = z.object({ words: z.array(z.string().min(1).max(80)).min(1).max(80) });
export const romanWordsOutput = z.object({ words: z.array(z.string().max(80)).max(80) });

/** The scene director (lib/scene-director.ts): the final script → what is on screen, part by part. */
export const sceneDirectorInput = z.object({
  display_text: z.string().min(1).max(5000),
  hook: z.string().min(1),
  cta: z.string().min(1),
  format: z.enum(["talking", "story"]),
  duration_s: z.number().positive(),
  /** The roles this brand's style kit can show, with what each one puts on screen. */
  roles: z.array(z.object({ role: z.enum(BEAT_ROLES), shows: z.string() })).min(2),
});

export const sceneDirectorOutput = z.object({
  beats: z
    .array(
      z.object({
        role: z.enum(BEAT_ROLES),
        at_words: z.string().trim().min(1).max(80),
        text: z.string().max(200),
        broll: z.string().max(100),
        backup: z.string().max(100),
        /** People the script names in this part (a name card). */
        names: z.array(z.string().max(60)).max(3).default([]),
        /** The story's steps so far, in the script's words (a timeline card). */
        timeline: z.array(z.string().max(40)).max(4).default([]),
        /** If this part is a split screen: a card over the picture in this look, or "none". */
        look: z.enum(["none", ...SPLIT_LOOKS]).default("none"),
      }),
    )
    .min(2)
    .max(12),
});

/** Studio Pop (lib/studio-director.ts): per part of the video, the main block and the words on screen. */
export const studioDirectorInput = z.object({
  duration_s: z.number().positive(),
  parts: z
    .array(
      z.object({
        n: z.number().int().min(1),
        role: z.enum(["hook", "point", "cta"]),
        /** The words said in this part, as written in the script. */
        line: z.string().min(1).max(800),
        /** How many stock clips or photos were found for it (0 to 4). */
        clips: z.number().int().min(0).max(4),
        /** True when a number is said in it. */
        has_number: z.boolean(),
        /** True when the word "follow" is said in it. */
        says_follow: z.boolean(),
      }),
    )
    .min(1)
    .max(40),
});

// Loose on purpose: the code (applyStudioRules) checks every block and keeps only words that are said.
export const studioDirectorOutput = z.object({
  parts: z
    .array(
      z.object({
        n: z.number().int(),
        block: z.enum(STUDIO_BLOCKS),
        /** One or two words for the big word (said in this part), or "". */
        big: z.string().max(60).default(""),
        /** Up to four words for the small line above it (said in this part), or "". */
        label: z.string().max(80).default(""),
        /** One or two words for a tilted sticker (said in this part), or "". */
        sticker: z.string().max(40).default(""),
        card: z.enum(STUDIO_CARDS).default("none"),
        /** Up to two names of PEOPLE said in this part, exactly as written, or []. */
        names: z.array(z.string().max(40)).max(4).default([]),
        /** A city, country or place said in this part, exactly as written, or "". */
        place: z.string().max(40).default(""),
        /** The whole script's mood (the same on every part): story, tips, sales or emotional. */
        mood: z.enum(["story", "tips", "sales", "emotional", ""]).default(""),
      }),
    )
    .max(40),
});

/** Which preview pictures of stock clips fit the line they would cover (vision). */
export const brollPickInput = z.object({
  line: z.string().min(1).max(600),
  search: z.string().min(1).max(120),
});

// Loose on purpose (a long reason must not throw the answer away); the code keeps only real picture numbers.
export const brollPickOutput = z.object({
  fits: z.array(z.number()),
  reason: z.string().default(""),
});

/** QA re-edit (lib/qa/revision.ts): the team's comment → which scenes to change and how. */
export const revisionNotesInput = z.object({
  comment: z.string().min(1).max(600),
  scenes: z
    .array(z.object({ n: z.number().int(), from_s: z.number(), to_s: z.number(), shows: z.string(), said: z.string() }))
    .min(1)
    .max(120),
});

export const revisionNotesOutput = z.object({
  changes: z.array(sceneChangeSchema).max(120),
  summary: z.string().default(""),
  cannot: z.string().default(""),
});

export const keyTermInput = z.object({
  /** brands.language: en | roman_urdu | hinglish. */
  language: z.string().min(2).max(20),
  terms: z
    .array(
      z.object({
        /** The term as written in the script (brand, name, offer, CTA word, dictionary word). */
        written: z.string().min(1).max(120),
        /** What speech-to-text heard there ("" = nothing). */
        heard: z.string().max(200),
      }),
    )
    .min(1)
    .max(30),
});

export const keyTermOutput = z.object({
  /** One per term, same order, `written` and `heard` copied exactly. */
  judgements: z.array(
    z.object({
      written: z.string().min(1),
      heard: z.string(),
      verdict: z.enum(["same_sound", "mispronounced"]),
      /** For "mispronounced": how the voice should be told to say it (letters and hyphens). "" for same_sound. */
      respelling: z.string(),
    }),
  ),
});

/** Consent clip face check: frames from the clip are sent as images. */
export const clipFaceInput = z.object({
  clip_name: z.string().min(1).max(300),
  frame_count: z.number().int().min(1).max(10),
});

export const clipFaceOutput = z.object({
  /** One entry per frame, in the order sent. */
  frames: z
    .array(
      z.object({
        /** How many human faces are visible in the frame. */
        faces: z.number().int().min(0).max(20),
        /** The main face is sharp, well lit, facing the camera and not covered. */
        face_clear: z.boolean(),
      }),
    )
    .min(1)
    .max(10),
});

/**
 * Gate 5 (p5-b2): visual and realism QA. Frames sampled from the final reel go in as images (in the
 * order of `frames`), each with the caption line on screen when it was taken.
 */
export const VISUAL_QA_FIELDS = [
  "face_natural",
  "mouth_area_clean",
  "hands_ok",
  "background_stable",
  "captions_readable",
  "captions_clear_of_face",
  "broll_matches_line",
  "no_stray_text",
  "first_frame_strong",
] as const;

export const visualQaInput = z.object({
  /** brands.language: en | roman_urdu | hinglish. */
  language: z.string().min(2).max(20),
  /** What the viewer reads (scripts.display_text). Also picks the MOCK_CLAUDE fixture. */
  display_text: z.string().min(1).max(5000),
  /** The caption style burned in (lib/captions.ts). */
  caption_style: z.enum(["big_words", "small_box", "minimal"]),
  frames: z
    .array(
      z.object({
        /** 0-based, the same order as the images. */
        index: z.number().int().min(0),
        at_seconds: z.number().min(0),
        kind: z.enum(["first", "every_2s", "broll", "last"]),
        /** The caption line on screen at that moment ("" = none). */
        caption: z.string().max(500),
        /** Scenes videos: the scene on screen (lib/style-kits.ts SCENE_TYPES); null = a plain edit. */
        scene: z.enum(SCENE_TYPES).nullable().default(null),
      }),
    )
    .min(1)
    .max(40),
});

/** A box in pixels of the full 1080x1920 frame (top < bottom, left < right). */
const frameBox = z.object({ top: z.number(), bottom: z.number(), left: z.number(), right: z.number() });

export const visualQaOutput = z.object({
  face_natural: z.boolean(),
  mouth_area_clean: z.boolean(),
  hands_ok: z.boolean(),
  background_stable: z.boolean(),
  captions_readable: z.boolean(),
  captions_clear_of_face: z.boolean(),
  broll_matches_line: z.boolean(),
  no_stray_text: z.boolean(),
  first_frame_strong: z.boolean(),
  /** 1 to 10: would a viewer believe this is a real recording? */
  realism_score: z.number().int().min(1).max(10),
  /** The face over the talking-head frames (its LOWEST position: chin = bottom), or null if no face. */
  face_box: frameBox.nullable(),
  /** The mouth over the talking-head frames, or null. */
  mouth_box: frameBox.nullable(),
  /** One per problem: which field it breaks, the frame index where it shows, and a short plain detail. */
  issues: z.array(z.object({ field: z.enum([...VISUAL_QA_FIELDS, "realism_score"]), frame: z.number().int().min(0), detail: z.string().min(1).max(500) })),
});

export type VisualQaInput = z.infer<typeof visualQaInput>;
export type VisualQaOutput = z.infer<typeof visualQaOutput>;
export type ClipFaceOutput = z.infer<typeof clipFaceOutput>;
export type BrandProfileOutput = z.infer<typeof brandProfileOutput>;
export type PlanOutput = z.infer<typeof planOutput>;
export type ScriptOutput = z.infer<typeof scriptOutput>;
export type ScriptQaOutput = z.infer<typeof scriptQaOutput>;
export type PronunciationOutput = z.infer<typeof pronunciationOutput>;
export type KeyTermOutput = z.infer<typeof keyTermOutput>;
