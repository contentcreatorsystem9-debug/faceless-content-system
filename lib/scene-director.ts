import type { z } from "zod";
import type { studioDirectorInput, studioDirectorOutput } from "@/lib/ai-schemas";
import type { ClaudeBrand, ClaudeImage } from "@/lib/claude";
import type { RunTask } from "@/lib/qa/script-pipeline";
import type { ScriptBeat } from "@/lib/scene-timing";
import { BEAT_ROLES, KIT_SCENES, SCENES_FOR_ROLE, type BeatRole, type SceneType, type StyleKitName } from "@/lib/style-kits";

// The scene director (2 Dec 2026): before an edit, one AI call reads the FINAL script and says what
// is on screen for each part (task scene_director), with a stock search written for that exact line.
// A second, small call looks at the preview pictures and keeps only clips that fit (broll_pick).
// Our code then applies fixed rules to the answer, so a bad answer can never invent a number or
// lose the speaker at the start and end. Any failure leaves the script writer's own beats.

export type DirectorInput = {
  displayText: string;
  hook: string;
  cta: string;
  format: "talking" | "story";
  durationS: number;
  styleKit: StyleKitName;
};

export type DirectorPlan = {
  beats: ScriptBeat[];
  /** First stock search → the second one to try when it finds nothing. */
  backups: Record<string, string>;
};

export type Director = {
  direct: (input: DirectorInput) => Promise<DirectorPlan>;
  /** Which of up to 3 preview pictures fit the line: 1-based, best first; [] = none. */
  pick: (input: { line: string; search: string; images: ClaudeImage[] }) => Promise<number[]>;
  /** Studio Pop: Claude's block per part (lib/studio-director.ts checks it). Absent in old fakes. */
  studio?: (input: z.infer<typeof studioDirectorInput>) => Promise<z.infer<typeof studioDirectorOutput>["parts"]>;
};

/** What each scene puts on screen, for the director. */
const SHOWS: Record<SceneType, string> = {
  full_face: "the speaker full screen",
  face_card: "the speaker with a numbered point card",
  split: "stock footage on top, the speaker below",
  broll_circle: "full screen stock footage, the speaker in a small circle",
  stat: "one big number with a short label",
  myth_fact: "a crossed-out myth, then the fact",
  checklist: "short items ticked one by one",
  before_after: "two stock pictures, before and after",
  document_zoom: "a drawn document with one line highlighted",
  review_card: "stars and a client quote",
  map_pin: "a drawn map with a pin on the place",
  question: "a question in a speech bubble",
  side_card: "the speaker with a small photo or icon card",
  end_card: "the closing card with the name and call to action",
};

/** The roles this kit can show, each with its first scene the kit allows (hook is always the face). */
export function rolesForKit(kit: StyleKitName): { role: BeatRole; shows: string }[] {
  const allowed = KIT_SCENES[kit];
  return BEAT_ROLES.flatMap((role) => {
    const type = SCENES_FOR_ROLE[role].find((t) => allowed.includes(t)) ?? "full_face";
    // A role that would only ever show the face again is left out (hook and cta always stay).
    if (type === "full_face" && role !== "hook") return [];
    return [{ role, shows: SHOWS[type] }];
  });
}

/** Number words that count as "the part says a number" (English, Roman Urdu, Hindi in Latin). */
const NUMBER_WORDS =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|billion|percent|half|double|ek|aik|do|teen|chaar|char|paanch|panch|chay|chhe|saat|aath|nau|das|bees|tees|chalees|pachas|sau|so|hazaar|hazar|lakh|crore|aadha|dugna)\b/i;

/** Words that say what a number counts. */
const UNITS = /\b(saal|mahine|mahina|hafte|hafta|din|ghante|ghanta|minute|second|rupay|lakh|crore|percent|log|guests|clients|years|months|weeks|days|hours|minutes)\b/;

const clean = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The words of each part: from its at_words to the next part's. A part not found gets "". */
function partTexts(beats: { at_words: string }[], displayText: string): string[] {
  const all = ` ${clean(displayText)} `;
  const starts: number[] = [];
  let from = 0;
  for (const beat of beats) {
    const at = all.indexOf(` ${clean(beat.at_words)} `, from);
    starts.push(at);
    if (at >= 0) from = at + 1;
  }
  return beats.map((_, i) => {
    if (starts[i]! < 0) return "";
    const next = starts.slice(i + 1).find((s) => s >= 0);
    return all.slice(starts[i]!, next ?? all.length).trim();
  });
}

/**
 * How much of an on-screen piece must be the script's own words. The first real run wrote a client
 * quote ("Great stay!") and a myth the script never said, so claims need most of their words said.
 */
const GROUNDED = { claim: 0.7, tip: 0.6 } as const;
/** These put a statement on screen that a viewer reads as fact. */
const CLAIMS: BeatRole[] = ["proof", "document", "myth", "steps", "compare", "place"];

/**
 * Some designs say something by themselves: MYTH / FACT calls a sentence false, and the stars of a
 * review card call it a client's words. The part must say so itself. (The model once showed a
 * plain sentence of a story as a "myth".)
 */
const FRAMING_CUES: Partial<Record<BeatRole, RegExp>> = {
  myth: /\b(myth|ghalat ?fehmi|galat ?fehmi|log (samajhte|sochte|kehte)|zyada ?tar log|aam khayal|haqeeqat|sach (yeh|ye)|people (think|believe)|most people|the truth)\b/,
  proof: /\b(client|customer|review|feedback|ne kaha|ne bataya|kehte hain|said|says|told)\b/,
};

/** True when every "|" piece of `text` is made mostly of words the script says. */
function grounded(text: string, said: Set<string>, share: number): boolean {
  return text.split("|").every((piece) => {
    const words = clean(piece).split(" ").filter((w) => w.length > 1 && !/^\d+$/.test(w));
    return words.length === 0 || words.filter((w) => said.has(w)).length / words.length >= share;
  });
}

/** Two parts may not start with the same words (only the first could be timed): keep the one with footage. */
function onePerStart<T extends { at_words: string; broll: string }>(beats: T[]): T[] {
  const out: T[] = [];
  for (const beat of beats) {
    const same = out.findIndex((b) => clean(b.at_words) === clean(beat.at_words));
    if (same < 0) out.push(beat);
    else if (beat.broll && !out[same]!.broll) out[same] = beat;
  }
  return out;
}

/**
 * Fixed rules over the director's answer (pure):
 *  - the first part is the hook (face) and the last is the cta;
 *  - on-screen text must be made of the script's own words (no invented quote, myth or step):
 *    otherwise the part shows the speaker;
 *  - a big number only when the part itself says a number;
 *  - stock searches only where the role uses footage.
 */
export function applyDirectorRules(
  answer: (ScriptBeat & { backup?: string; names?: string[]; timeline?: string[] })[],
  displayText: string,
): DirectorPlan {
  const raw = onePerStart(answer);
  const texts = partTexts(raw, displayText);
  const said = new Set(clean(displayText).split(" "));
  const backups: Record<string, string> = {};
  const beats = raw.map((beat, i) => {
    let { role, text, broll } = beat;
    if (i === 0) role = "hook";
    else if (i === raw.length - 1) role = "cta";
    const cue = FRAMING_CUES[role];
    if (cue && !cue.test(texts[i]!)) {
      role = "point";
      text = "";
    }
    if (role === "stat") {
      const [value = "", label = ""] = text.split("|");
      const numberSaid = /\d/.test(texts[i]!) || NUMBER_WORDS.test(texts[i]!);
      if (!numberSaid || !/\d/.test(value)) {
        role = "point";
        text = "";
      } else if (!label || !grounded(label, said, GROUNDED.tip)) {
        // The unit the script says after the number ("do hafte" gives "hafte"), else the number alone.
        const unit = texts[i]!.match(UNITS)?.[0];
        text = unit ? `${value}|${unit}` : value;
      }
    } else if (CLAIMS.includes(role) && !grounded(text, said, GROUNDED.claim)) {
      // Footage may still show (a place); the words may not.
      if (role !== "place" && role !== "compare") role = "point";
      text = "";
    } else if (!grounded(text, said, GROUNDED.tip)) {
      text = "";
    }
    if (role === "hook" || role === "cta") text = "";
    // A year or a figure written in digits always gets the big number.
    const digits = texts[i]!.match(/(?:^| )(\d{1,4})(?= |$)/)?.[1];
    if (digits && !["hook", "cta", "stat"].includes(role)) {
      role = "stat";
      text = digits;
    }
    // Any middle part may be shown with footage; the editor decides (lib/style-kits.ts planScenes).
    if (role === "hook" || role === "cta" || role === "stat") broll = "";
    // The speaker is already talking to the camera: footage of another person doing it confuses.
    if (/\b(to|at) (the )?camera\b/i.test(broll)) broll = "";
    const first = broll.split("|").map((p) => p.trim());
    const second = (beat.backup ?? "").split("|").map((p) => p.trim());
    first.forEach((query, x) => {
      if (query && second[x] && second[x] !== query) backups[query] = second[x]!;
    });
    // Names and timeline steps must be the script's own words (a card states them as fact).
    const middle = role !== "hook" && role !== "cta";
    // Full names only: a single first name is almost always the speaker ("aap ka bhai Zain").
    const names = middle ? (beat.names ?? []).map((n) => n.trim()).filter((n) => n.split(/\s+/).length >= 2 && grounded(n, said, 1)) : [];
    const steps = middle ? (beat.timeline ?? []).map((n) => n.trim()).filter((n) => n && grounded(n, said, GROUNDED.claim)) : [];
    return {
      role,
      at_words: beat.at_words,
      text,
      broll,
      ...(beat.look ? { look: beat.look } : {}),
      ...(names.length > 0 ? { names } : {}),
      ...(steps.length >= 2 ? { timeline: steps } : {}),
    };
  });
  return { beats, backups };
}

/** The real director: both calls go through runClaudeTask with this brand's context. */
export function createDirector(brand: () => Promise<ClaudeBrand>, run: RunTask): Director {
  let loaded: Promise<ClaudeBrand> | null = null;
  const context = () => (loaded ??= brand());
  return {
    async direct(input) {
      const answer = await run("scene_director", {
        brand: await context(),
        input: {
          display_text: input.displayText,
          hook: input.hook,
          cta: input.cta,
          format: input.format,
          duration_s: Math.round(input.durationS * 10) / 10,
          roles: rolesForKit(input.styleKit),
        },
      });
      return applyDirectorRules(answer.beats, input.displayText);
    },
    async pick({ line, search, images }) {
      const answer = await run("broll_pick", { brand: await context(), input: { line, search }, images });
      return [...new Set(answer.fits)].filter((n) => Number.isInteger(n) && n >= 1 && n <= images.length);
    },
    async studio(input) {
      return (await run("studio_director", { brand: await context(), input })).parts;
    },
  };
}
