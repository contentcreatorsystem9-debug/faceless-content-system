import { z } from "zod";
import type { studioDirectorInput } from "@/lib/ai-schemas";
import { normalizeToken } from "@/lib/captions";
import { spokenNumber } from "@/lib/number-words";
import { STUDIO_BLOCKS, STUDIO_CARDS, STUDIO_MEDIA_NEEDED, type StudioBlock, type StudioCard } from "@/lib/studio-blocks";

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
});
export type StudioChoice = z.infer<typeof studioChoiceSchema>;

/** Saved in the template plan (lib/template-edit.ts) so a re-edit keeps the same blocks. */
export const studioDirectionSchema = z.object({
  by: z.enum(["ai", "rules"]),
  parts: z.array(studioChoiceSchema).max(40),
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
/**
 * The search bar types the line, so it belongs only where the speaker asks to type or look
 * something up (17 Dec 2026: it typed half sentences in the middle of the video for no reason).
 */
const ASK_WORDS = /^(comment|search|google|type|likh|likhen|likhein|likho|dm|message|link|bio|search|dhoond|dhundo)/;
export const saysAsk = (line: string) => tokens(line).some((w) => ASK_WORDS.test(w));
/** A chart card only where the line is about growth (it showed next to a name for no reason). */
const GROWTH_WORDS = /^(badh|barh|grow|growth|viral|increase|profit|sale|sales|double|tarakki|taraqqi|kamai|income|revenue|munafa|zyada|ziada|upar)/;
export const saysGrowth = (line: string) => /\d+\s*%|percent/i.test(line) || tokens(line).some((w) => GROWTH_WORDS.test(w));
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

type Answer = { n: number; block: StudioBlock; big?: string; label?: string; sticker?: string; card?: StudioCard };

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

/** Blocks a middle part may take, best first, by what it has. */
function pointOrder(part: StudioPartInput): StudioBlock[] {
  return [
    ...(hasNumber(part.line) ? (["number"] as const) : []),
    ...(part.clips >= 2 ? (["reels", "wall", "phone"] as const) : []),
    ...(part.clips >= 1 ? (["photos"] as const) : []),
    "cards",
    "search_bar",
    "kinetic",
    "big_word",
  ];
}

/** May this part show this block? */
function allowed(block: StudioBlock, part: StudioPartInput, first: boolean, last: boolean): boolean {
  if (part.clips < STUDIO_MEDIA_NEEDED[block]) return false;
  if (block === "number" && !hasNumber(part.line)) return false;
  if (block === "search_bar" && !saysAsk(part.line)) return false;
  if (block === "follow") return last && saysFollow(part.line);
  if (first) return block === "big_word" || block === "kinetic";
  return true;
}

/**
 * The final choice per part. `answer` is Claude's (null = Claude failed or was not asked): its block
 * is kept when the rules allow it, else the rules pick one (the block used least so far, never the
 * one just before). Words are kept only when said in that part.
 */
export function applyStudioRules(parts: StudioPartInput[], answer: Answer[] | null): StudioDirection {
  const byN = new Map((answer ?? []).map((a) => [a.n, a]));
  const used = new Map<StudioBlock, number>();
  const choices: StudioChoice[] = [];
  parts.forEach((part, i) => {
    const first = i === 0;
    const last = i === parts.length - 1 && part.role === "cta";
    const asked = byN.get(part.n);
    const previous = choices.at(-1)?.block;
    let block: StudioBlock;
    if (asked && allowed(asked.block, part, first, last) && asked.block !== previous) block = asked.block;
    else if (first) block = "big_word";
    else if (last && saysFollow(part.line)) block = "follow";
    else {
      const order = last ? (["search_bar", "big_word", "cards", "kinetic"] as StudioBlock[]) : pointOrder(part);
      const open = order.filter((b) => b !== previous && allowed(b, part, false, last));
      // The number stays first when one is said; otherwise the block used least so far.
      block = open[0] === "number" ? "number" : ([...open].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0] ?? "big_word");
    }
    used.set(block, (used.get(block) ?? 0) + 1);
    const word = block === "number" ? numberIn(part.line) : (said(asked?.big, part.line, "big") ?? bigFallback(part));
    // A number word chosen as the big word is shown as digits too ("IKTEES" never fills the screen).
    const big = word && block !== "number" ? (spokenNumber(word) ?? word) : word;
    const label = said(asked?.label, part.line, "label") ?? cleanWords(part.line).slice(0, 3).join(" ");
    const sticker = said(asked?.sticker, part.line, "sticker");
    choices.push({
      n: part.n,
      block,
      ...(big ? { big } : {}),
      ...(label ? { label } : {}),
      ...(sticker ? { sticker } : {}),
      card: asked?.card === "chart" && !saysGrowth(part.line) ? "none" : (asked?.card ?? "none"),
    });
  });
  return { by: answer ? "ai" : "rules", parts: choices };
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
