import { z } from "zod";
import type { studioDirectorInput } from "@/lib/ai-schemas";
import { normalizeToken } from "@/lib/captions";
import { spokenNumber } from "@/lib/number-words";
import { STUDIO_BLOCKS, STUDIO_CARDS, STUDIO_MEDIA_NEEDED, type StudioBlock, type StudioCard } from "@/lib/studio-blocks";
import { guessMood, STUDIO_MOODS, studioLooksSchema, type StudioMood } from "@/lib/studio-looks";

// Studio Pop director (owner, 16 Dec 2026). After the B-roll pick, Claude (task studio_director)
// chooses for each part of the video ONE main block (spinning reel cards, wall cards, a phone feed,
// a big word behind the head...) and the few words it shows. The code then enforces the rules
// (applyStudioRules): the hook opens on a big word, the ask is the follow bar, a block needs its clips,
// a number only when a number is said, never the same block twice in a row, and every word on
// screen is copied from what is said in that part. If Claude fails, the same rules choose alone.
// Pure apart from directStudio, which calls Claude through runClaudeTask.

export const studioChoiceSchema = z.object({
  n: z.number().int().min(1),
  block: z.enum(STUDIO_BLOCKS),
  big: z.string().max(60).optional(),
  label: z.string().max(80).optional(),
  sticker: z.string().max(40).optional(),
  card: z.enum(STUDIO_CARDS),
  /** People named in this part (said in it), shown as name cards (18 Dec 2026). */
  names: z.array(z.string().max(40)).max(2).optional(),
  /** A place said in this part, shown on a map pin. */
  place: z.string().max(40).optional(),
});
export type StudioChoice = z.infer<typeof studioChoiceSchema>;

/** Saved in the template plan (lib/template-edit.ts) so a re-edit keeps the same blocks. */
export const studioDirectionSchema = z.object({
  by: z.enum(["ai", "rules"]),
  parts: z.array(studioChoiceSchema).max(40),
  /** The script's mood (Claude's, else from the words): it orders the looks (lib/studio-looks.ts). */
  mood: z.enum(STUDIO_MOODS).optional(),
  /** The looks this video was drawn with (chosen once; a re-edit keeps them). */
  looks: studioLooksSchema.optional(),
});
export type StudioDirection = z.infer<typeof studioDirectionSchema>;

/** One part as the director sees it. */
export type StudioPartInput = {
  n: number;
  role: "hook" | "point" | "cta";
  line: string;
  /** Clips or photos found for it (the main pick + the others that fitted). */
  clips: number;
  /** A short word the template planner already chose (keyword or big number), if any. */
  keyword?: string;
};

const tokens = (text: string) => text.split(/\s+/).map(normalizeToken).filter(Boolean);

/** True when every word of `phrase` is said, in order and next to each other, in `line`. */
export function saidIn(phrase: string, line: string): boolean {
  const want = tokens(phrase);
  const have = tokens(line);
  if (want.length === 0) return false;
  for (let i = 0; i + want.length <= have.length; i++) if (want.every((w, j) => have[i + j] === w)) return true;
  return false;
}

/** A number is said: in digits, or in Roman Urdu / Hindi words ("ikkees", "do hazaar"). */
const hasNumber = (line: string) => /\d/.test(line) || spokenNumber(line) !== undefined;
const saysFollow = (line: string) => tokens(line).some((w) => w.startsWith("follow"));
/** The words of the closing ask. follow / subscribe always ask; the others only next to an ask word. */
const ASK_ALWAYS = /^(follow|subscribe)$/;
const ASK_MAYBE = /^(share|like|comment|save)$/;
const ASK_JOIN = /^(aur|and|or|ya|ko|bhi|please|plz|zaroor|zarur)$/;
const ASK_VERB = /^(karein|karen|krein|kren|karo|kro|kar|kr|kijiye|kijie|kariye|karna|krna|kardo|kardein|dein|den|do|lein|len|lo|now|video|post|reel|channel)$/;
/**
 * The ask word said in the line ("follow", "share", "subscribe", ...), or undefined (owner, 19 Dec
 * 2026: "jab bhi follow / share / subscribe bole to wo main caption bane, sir ke peeche"). share,
 * like, comment and save count only in an ask ("like aur share karein", "share karo"), not in "market
 * share" or "I like it". The first ask word of the line, as it is said. Pure.
 */
export function askWordIn(line: string): string | undefined {
  const raw = cleanWords(line);
  const asSaid = (w: string) => raw.find((r) => normalizeToken(r) === w) ?? w;
  const words = tokens(line);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (ASK_ALWAYS.test(w)) return asSaid(w);
    if (!ASK_MAYBE.test(w)) continue;
    // Walk on through a list of asks ("like, share aur follow") to the verb that ends it.
    for (let j = i + 1; j < Math.min(words.length, i + 6); j++) {
      const next = words[j]!;
      if (ASK_VERB.test(next) || ASK_ALWAYS.test(next)) return asSaid(w);
      if (!ASK_JOIN.test(next) && !ASK_MAYBE.test(next)) break;
    }
  }
  return undefined;
}
/**
 * The search bar types the line, so it belongs only where the speaker asks to type or look
 * something up (17 Dec 2026: it typed half sentences in the middle of the video for no reason).
 */
const ASK_WORDS = /^(comment|search|google|type|likh|likhen|likhein|likho|dm|message|link|bio|search|dhoond|dhundo)/;
export const saysAsk = (line: string) => tokens(line).some((w) => ASK_WORDS.test(w));
/**
 * A line people would type into a search (owner, 18 Dec 2026: "search bar kabhi kabhi, scenes ke
 * mutabiq"): a question or a "best / how to" line. It may get the search bar once a video, when it
 * has no pictures of its own ("kya" alone is too common in Urdu to count).
 */
const QUESTION_WORDS = /^(kaise|kaisay|kesay|kyun|kyon|kiyon|kab|kahan|kaun|konsa|kaunsa|kitna|kitne|kitni|how|why|which|where|best|top)$/;
export const saysQuestion = (line: string) => line.includes("?") || tokens(line).some((w) => QUESTION_WORDS.test(w));
/** A chart card only where the line is about growth (it showed next to a name for no reason). */
const GROWTH_WORDS = /^(badh|barh|grow|growth|viral|increase|profit|sale|sales|double|tarakki|taraqqi|kamai|income|revenue|munafa|zyada|ziada|upar)/;
export const saysGrowth = (line: string) => /\d+\s*%|percent/i.test(line) || tokens(line).some((w) => GROWTH_WORDS.test(w));
/**
 * The phone feed and the spinning reel cards only where the line is about phones, apps, social
 * media or videos (owner, 17 Dec 2026: every Studio Pop video got a phone and reels whatever it said).
 */
const SCREEN_WORDS = /^(phone|mobile|app|apps|instagram|insta|tiktok|youtube|facebook|reel|reels|short|shorts|video|videos|content|social|scroll|post|posts|story|stories|followers|views|online|internet|whatsapp|screen)$/;
export const saysScreen = (line: string) => tokens(line).some((w) => SCREEN_WORDS.test(w));
/**
 * A line about a phone itself (owner, 18 Dec 2026: "mobile" was said and no phone came, because the
 * part had no clips): the phone feed always comes, with drawn posts when there are no clips.
 */
const PHONE_WORDS = /^(phone|phones|mobile|mobiles|smartphone|app|apps|instagram|insta|tiktok|youtube|facebook|reel|reels|scroll|scrolling|whatsapp|screen|social)$/;
export const saysPhone = (line: string) => tokens(line).some((w) => PHONE_WORDS.test(w));
/** An app card only where the line is about an app, a website, a form or a document (not on every part without a picture). */
const DOC_WORDS = /^(document|documents|file|files|form|forms|contract|agreement|paper|papers|report|invoice|bill|receipt|certificate|license|licence)$/;
const MENU_WORDS = /^(app|apps|website|site|menu|order|orders|booking|bookings|book|portal|dashboard|account|login|software|tool|tools|online)$/;
export function cardFor(line: string): StudioCard {
  const words = tokens(line);
  if (words.some((w) => DOC_WORDS.test(w))) return "doc";
  if (words.some((w) => MENU_WORDS.test(w))) return "menu";
  return "none";
}
/** Several cards only where the line lists things (tips, steps, ways, things). */
const LIST_WORDS = /^(tips|tip|steps|step|tareeqe|tariqe|tareeke|cheezein|cheezain|cheezen|points|ways|reasons|wajah|wajahen|list|options|mistakes|ghaltiyan|ghaltiyaan)$/;
const saysList = (line: string) => tokens(line).some((w) => LIST_WORDS.test(w));
const cleanWords = (line: string) => line.replace(/[^\p{L}\p{N}%'$ -]+/gu, " ").split(/\s+/).filter(Boolean);

/** The number said in a line, as written ("2007", "50%"), or in words as digits ("ikkees" → "21"), or undefined. */
export function numberIn(line: string): string | undefined {
  for (const w of line.split(/\s+/)) {
    const text = w.replace(/[^\d%.,$]/g, "").replace(/[.,]+$/, "");
    if (/\d/.test(text) && text.length <= 7) return text;
  }
  // Said in words: shown as digits ("ikkees" → "21").
  return spokenNumber(line);
}

/** The Claude input for these parts. */
export function studioDirectorInputFor(parts: StudioPartInput[], durationS: number) {
  return {
    duration_s: Math.round(durationS * 10) / 10,
    parts: parts.map((p) => ({
      n: p.n,
      role: p.role,
      line: p.line.slice(0, 800) || "…",
      clips: Math.max(0, Math.min(4, p.clips)),
      has_number: hasNumber(p.line),
      says_follow: saysFollow(p.line),
    })),
  };
}

type Answer = { n: number; block: StudioBlock; big?: string; label?: string; sticker?: string; card?: StudioCard; names?: string[]; place?: string; mood?: StudioMood | "" };

/** The mood Claude gave most often, else the one the words give. */
function moodOf(answer: Answer[] | null, parts: StudioPartInput[]): StudioMood {
  const counts = new Map<StudioMood, number>();
  for (const a of answer ?? []) if (a.mood) counts.set(a.mood, (counts.get(a.mood) ?? 0) + 1);
  const top = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
  return top ? top[0] : guessMood(parts.map((p) => p.line));
}

/** A name or a place Claude gave, kept only when it is said in the line (at most 3 words, 24 letters). */
function properSaid(text: string | undefined, line: string): string | undefined {
  const clean = (text ?? "").trim().replace(/\s+/g, " ");
  if (!clean || clean.split(" ").length > 3 || clean.length > 24) return undefined;
  return saidIn(clean, line) ? clean : undefined;
}

const MAX_WORDS = { big: 2, label: 4, sticker: 2 } as const;
const MAX_CHARS = { big: 16, label: 30, sticker: 14 } as const;

/** Words the director wrote, kept only if they are said in the line and short enough. */
function said(text: string | undefined, line: string, kind: keyof typeof MAX_WORDS): string | undefined {
  const clean = (text ?? "").trim().replace(/\s+/g, " ");
  if (!clean || clean.split(" ").length > MAX_WORDS[kind] || clean.length > MAX_CHARS[kind]) return undefined;
  return saidIn(clean, line) ? clean : undefined;
}

/** The big word when the director gave none that is said: the planner's keyword, else the longest word. */
function bigFallback(part: StudioPartInput): string | undefined {
  if (part.keyword && saidIn(part.keyword, part.line) && part.keyword.length <= MAX_CHARS.big) return part.keyword;
  const longest = cleanWords(part.line)
    .filter((w) => w.length >= 4 && w.length <= MAX_CHARS.big && !/\d/.test(w))
    .sort((a, b) => b.length - a.length)[0];
  return longest;
}

/**
 * Blocks a middle part may take, best first, by what it SAYS and what it has (owner, 17 Dec 2026:
 * the edit must follow the script, not show every block in turn). A number when one is said; the
 * pictures picked for this line (they were checked to fit it); a phone or reels only for screen
 * talk; cards only for a list; else the words themselves.
 */
function pointOrder(part: StudioPartInput, twoTurn: "photos" | "phone" = "photos"): StudioBlock[] {
  const screen = saysScreen(part.line);
  return [
    ...(hasNumber(part.line) ? (["number"] as const) : []),
    ...(saysAsk(part.line) ? (["search_bar"] as const) : []),
    ...(saysPhone(part.line) || (part.clips >= 2 && screen) ? (["phone"] as const) : []),
    // By how many fitting pictures there are (owner, 18 Dec 2026): 3 or 4 spin in as reel cards,
    // 2 come in one on each side or in two tilted phones (taking turns), 1 beside the speaker.
    ...(part.clips >= 3 ? (["reels", "wall"] as const) : []),
    ...(part.clips === 2 ? (twoTurn === "phone" ? (["phone", "photos"] as const) : (["photos", "phone"] as const)) : []),
    ...(part.clips >= 1 ? (["photos"] as const) : []),
    ...(saysList(part.line) || cardFor(part.line) !== "none" ? (["cards"] as const) : []),
    ...(saysQuestion(part.line) ? (["search_bar"] as const) : []),
    "kinetic",
    "big_word",
  ];
}

/** May this part show this block? */
function allowed(block: StudioBlock, part: StudioPartInput, first: boolean, last: boolean): boolean {
  // A line about a phone gets the phone feed with or without clips (drawn posts fill it).
  if (block === "phone" && saysPhone(part.line)) return !first && !last;
  if (part.clips < STUDIO_MEDIA_NEEDED[block]) return false;
  if (block === "number" && !hasNumber(part.line)) return false;
  if (block === "search_bar" && !saysAsk(part.line) && !saysQuestion(part.line)) return false;
  // The phones show the line's own clips: with 2 of them (taking turns with the side photos), or more
  // when the line is about screens. Reel cards: 3 or more pictures, or 2 when the line is about screens.
  if (block === "phone" && part.clips !== 2 && !saysScreen(part.line)) return false;
  if (block === "reels" && part.clips < 3 && !saysScreen(part.line)) return false;
  if (block === "follow") return last && saysFollow(part.line);
  if (first) return block === "big_word" || block === "kinetic";
  return true;
}

/**
 * The final choice per part. `answer` is Claude's (null = Claude failed or was not asked): its block
 * is kept when the rules allow it (it has its clips, a number is said, the line is about a screen...),
 * else the first block that fits what the part says (never the same one as just before). Words are
 * kept only when said in that part.
 */
export function applyStudioRules(parts: StudioPartInput[], answer: Answer[] | null): StudioDirection {
  const byN = new Map((answer ?? []).map((a) => [a.n, a]));
  const choices: StudioChoice[] = [];
  parts.forEach((part, i) => {
    const first = i === 0;
    const last = i === parts.length - 1 && part.role === "cta";
    const asked = byN.get(part.n);
    const previous = choices.at(-1)?.block;
    let block: StudioBlock;
    // A line about a phone always shows a screen: Claude's reels or wall are screens too and stay;
    // anything else becomes the phone feed (not twice in a row, never over a said number).
    const screenAsked = asked && (asked.block === "reels" || asked.block === "wall" || asked.block === "phone") && allowed(asked.block, part, first, last);
    if (!first && !last && saysPhone(part.line) && !hasNumber(part.line) && previous !== "phone" && !screenAsked) block = "phone";
    else if (asked && allowed(asked.block, part, first, last)) block = asked.block;
    else if (first) block = "big_word";
    else if (last && saysFollow(part.line)) block = "follow";
    else {
      // Two pictures: the side photos and the tilted phones take turns through the video.
      const lastTwo = choices.filter((c) => c.block === "photos" || c.block === "phone").at(-1)?.block;
      const order = last ? (["search_bar", "big_word", "cards", "kinetic"] as StudioBlock[]) : pointOrder(part, lastTwo === "photos" ? "phone" : "photos");
      const open = order.filter((b) => allowed(b, part, false, last));
      // What fits best; the next one when it would repeat the part just before (two big words in a row look the same).
      block = (open[0] === previous ? (open[1] ?? open[0]) : open[0]) ?? "big_word";
    }
    // A question line's search bar comes once a video (a real "comment / search" ask may repeat it).
    if (block === "search_bar" && !saysAsk(part.line) && choices.some((c) => c.block === "search_bar")) block = previous === "kinetic" ? "big_word" : "kinetic";
    // The closing ask is the big word whenever it is said (follow, share, subscribe...).
    const word = block === "number" ? numberIn(part.line) : (askWordIn(part.line) ?? said(asked?.big, part.line, "big") ?? bigFallback(part));
    // A number word chosen as the big word is shown as digits too ("IKTEES" never fills the screen).
    const big = word && block !== "number" ? (spokenNumber(word) ?? word) : word;
    const label = said(asked?.label, part.line, "label") ?? cleanWords(part.line).slice(0, 3).join(" ");
    const sticker = said(asked?.sticker, part.line, "sticker");
    // Names and places only from Claude (the rules cannot tell a name from a word), and only when said.
    const names = [...new Set((asked?.names ?? []).map((n) => properSaid(n, part.line)).filter((n): n is string => !!n))].slice(0, 2);
    const place = properSaid(asked?.place, part.line);
    choices.push({
      n: part.n,
      block,
      ...(big ? { big } : {}),
      ...(label ? { label } : {}),
      ...(sticker ? { sticker } : {}),
      // Claude's card (a chart only for growth); without Claude, a card only when the line is about an app or a document.
      card: asked?.card === "chart" && !saysGrowth(part.line) ? "none" : (asked?.card ?? cardFor(part.line)),
      ...(names.length ? { names } : {}),
      ...(place && !names.includes(place) ? { place } : {}),
    });
  });
  return { by: answer ? "ai" : "rules", parts: choices, mood: moodOf(answer, parts) };
}

/** Claude chooses, the rules check. No Claude (`ask` absent) or any failure (no key, a refusal, a bad answer) → the rules alone. */
export async function directStudio(input: {
  parts: StudioPartInput[];
  durationS: number;
  ask?: (input: z.infer<typeof studioDirectorInput>) => Promise<Answer[]>;
}): Promise<StudioDirection> {
  if (!input.ask) return applyStudioRules(input.parts, null);
  try {
    return applyStudioRules(input.parts, await input.ask(studioDirectorInputFor(input.parts, input.durationS)));
  } catch (error) {
    console.warn(`[studio-director] Claude did not choose; the rules choose: ${error instanceof Error ? error.message.slice(0, 160) : "failed"}`);
    return applyStudioRules(input.parts, null);
  }
}

/**
 * The director's view of template parts: the line, how many pictures each has (the main pick + the
 * other fitting ones, or `counts` when the downloads are known) and the planner's keyword.
 */
export function studioInputsOf(
  parts: { n: number; role: StudioPartInput["role"]; line: string; media?: unknown; more_media?: unknown[]; keyword?: { text: string }; giant?: { text: string } }[],
  counts?: Record<number, number>,
): StudioPartInput[] {
  return parts.map((p) => {
    const keyword = p.giant?.text ?? p.keyword?.text;
    return {
      n: p.n,
      role: p.role,
      line: p.line,
      clips: counts ? (counts[p.n] ?? 0) : p.media ? 1 + (p.more_media?.length ?? 0) : 0,
      ...(keyword ? { keyword } : {}),
    };
  });
}
