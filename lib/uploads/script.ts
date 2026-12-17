import type { ClaudeBrand } from "@/lib/claude";
import type { EditJob } from "@/lib/edit-flow";
import { PlainError } from "@/lib/plain-error";
import type { QaBrand, RunTask } from "@/lib/qa/script-pipeline";
import type { Director, DirectorPlan } from "@/lib/scene-director";
import type { Transcript } from "@/lib/stt";
import { kitNameForBrand, STYLE_KITS } from "@/lib/style-kits";
import { uploadRawPath, type UploadMeta } from "@/lib/uploads/meta";

// An uploaded recording has no script. What the person said becomes one: the heard words (written
// in Roman letters when they came in Urdu or Hindi letters) are the captions, the first sentence is
// the hook and the last the closing line. Pure apart from the AI call passed in.

/** What the AI is told about whose video this is (there is no client). */
export const UPLOAD_CONTEXT: QaBrand = {
  id: null,
  name: "Team upload",
  niche: null,
  audience: null,
  offers: null,
  tone: null,
  sound_answers: {},
  samples: null,
  banned_words: [],
  language: "roman_urdu",
  profile_md: null,
  pillars: null,
  words_per_second: 2.3,
  is_managed: false,
  autopilot_level: "off",
};

export const NO_WORDS = "No words were heard in this video. Upload a video where a person is talking.";
export const NOT_ROMAN = "The words could not be written in Roman letters. Press Try again.";

const NOT_LATIN = /[\p{Script=Arabic}\p{Script=Devanagari}]/u;
const ROMAN_CHUNK = 60;
/** At most this many AI calls for one video's words (a wrong count makes the pieces smaller). */
export const ROMAN_MAX_CALLS = 40;

/**
 * The same words with the same times, in Latin letters (so the caption fonts can draw them).
 * One word for one word is what keeps the timings. A wrong count (the AI merged or split a word)
 * is asked once more; still wrong, the piece is halved and each half asked again, down to single
 * words (17 Dec 2026: a 60-word piece came back with the wrong count twice and the whole edit
 * stopped). A single word that comes back as two ("2000" → "do hazaar") stays one caption word.
 */
export async function romanTranscript(transcript: Transcript, run: RunTask, brand: ClaudeBrand = UPLOAD_CONTEXT): Promise<Transcript> {
  if (!transcript.words.some((w) => NOT_LATIN.test(w.text))) return transcript;
  const words = transcript.words.map((w) => ({ ...w }));
  let calls = 0;
  const ask = async (texts: string[]): Promise<string[]> => {
    if (++calls > ROMAN_MAX_CALLS) throw new PlainError(NOT_ROMAN);
    return (await run("roman_words", { brand, input: { words: texts.map((t) => t.slice(0, 80)) } })).words;
  };
  const roman = async (texts: string[]): Promise<string[]> => {
    if (!texts.some((t) => NOT_LATIN.test(t))) return texts;
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = await ask(texts);
      if (answer.length === texts.length) return answer;
      if (texts.length === 1 && answer.length > 1) return [answer.join(" ")];
    }
    if (texts.length === 1) throw new PlainError(NOT_ROMAN);
    const half = Math.ceil(texts.length / 2);
    return [...(await roman(texts.slice(0, half))), ...(await roman(texts.slice(half)))];
  };
  for (let from = 0; from < words.length; from += ROMAN_CHUNK) {
    const part = words.slice(from, from + ROMAN_CHUNK);
    const out = await roman(part.map((w) => w.text));
    out.forEach((text, i) => {
      if (text.trim() && !NOT_LATIN.test(text)) words[from + i]!.text = text.trim();
    });
  }
  console.info(`[upload] roman words: ${words.length} words, ${calls} AI call${calls === 1 ? "" : "s"}`);
  return { ...transcript, words };
}

const ENDS = /[.?!۔؟।]["')]?$/;

/** The first sentence (at most 12 words). */
export function hookOf(text: string): string {
  const words = text.trim().split(/\s+/);
  const end = words.findIndex((w) => ENDS.test(w));
  return words.slice(0, end >= 0 && end < 12 ? end + 1 : Math.min(12, words.length)).join(" ");
}

/** The last sentence (at most 20 words). */
export function ctaOf(text: string): string {
  const words = text.trim().split(/\s+/);
  let start = words.length - 2;
  while (start >= 0 && !ENDS.test(words[start]!)) start--;
  const from = start >= 0 && words.length - start - 1 <= 20 ? start + 1 : Math.max(0, words.length - 10);
  return words.slice(from).join(" ");
}

export function displayTextOf(transcript: Transcript): string {
  const text = transcript.words.map((w) => w.text.trim()).filter(Boolean).join(" ");
  if (!text) throw new PlainError(NO_WORDS);
  return text.slice(0, 5000);
}

/** Which words the team replaced: [old, new] pairs from a word-by-word comparison. */
export function replacedWords(before: string, after: string): [string, string][] {
  const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const a = before.split(/\s+/).map(bare).filter(Boolean);
  const b = after.split(/\s+/).map(bare).filter(Boolean);
  // Longest common run of words; what lies between two common words was replaced.
  const same = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) same[i]![j] = a[i] === b[j] ? same[i + 1]![j + 1]! + 1 : Math.max(same[i + 1]![j]!, same[i]![j + 1]!);
  }
  const pairs: [string, string][] = [];
  let gone: string[] = [];
  let came: string[] = [];
  const flush = () => {
    if (gone.length > 0 && came.length > 0) {
      if (gone.length === came.length) gone.forEach((word, k) => pairs.push([word, came[k]!]));
      else pairs.push([gone.join(" "), came.join(" ")]);
    }
    gone = [];
    came = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush();
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && same[i + 1]![j]! >= same[i]![j + 1]!)) gone.push(a[i++]!);
    else came.push(b[j++]!);
  }
  flush();
  return pairs;
}

/** The words on cards follow the corrected words too (same scenes, same footage). */
/** Replaces the team's corrected words wherever they stand as whole words in a text. */
function wordFixer(before: string, after: string): (text: string) => string {
  const pairs = replacedWords(before, after);
  return (text: string) =>
    pairs.reduce((out, [from, to]) => {
      const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"), () => to);
    }, text);
}

/**
 * A template video's plan follows the corrected words too: each part's line, its keyword and giant
 * word, and the Studio Pop big word / label / sticker (17 Dec 2026: correcting "iktees" left the
 * giant IKTEES on screen, because the saved Studio Pop words were never touched).
 */
export function correctedTemplatePlan<T extends NonNullable<EditJob["templatePlan"]>>(plan: T, before: string, after: string): T {
  const fix = wordFixer(before, after);
  const timed = <T extends { text: string }>(t: T | undefined) => (t ? { ...t, text: fix(t.text) } : t);
  return {
    ...plan,
    parts: plan.parts.map((part) => ({
      ...part,
      line: fix(part.line),
      ...(part.keyword ? { keyword: timed(part.keyword) } : {}),
      ...(part.giant ? { giant: timed(part.giant) } : {}),
    })),
    ...(plan.studio
      ? {
          studio: {
            ...plan.studio,
            parts: plan.studio.parts.map((c) => ({
              ...c,
              ...(c.big ? { big: fix(c.big) } : {}),
              ...(c.label ? { label: fix(c.label) } : {}),
              ...(c.sticker ? { sticker: fix(c.sticker) } : {}),
            })),
          },
        }
      : {}),
  };
}

export function correctedPlan<T extends { scenes: { text?: string; items?: string[] }[] }>(plan: T, before: string, after: string): T {
  const fix = wordFixer(before, after);
  return {
    ...plan,
    scenes: plan.scenes.map((scene) => ({
      ...scene,
      ...(scene.text ? { text: fix(scene.text) } : {}),
      ...(scene.items ? { items: scene.items.map(fix) } : {}),
    })),
  };
}

/** The edit job of an uploaded recording: the same editor and scenes as a client video. */
export function uploadJob(meta: Pick<UploadMeta, "id" | "display_text" | "transcript">, captionRenderer: "ass" | "remotion" = "ass"): EditJob {
  if (!meta.display_text || !meta.transcript) throw new PlainError(NO_WORDS);
  const styleKit = kitNameForBrand({});
  const kit = STYLE_KITS[styleKit];
  return {
    videoId: meta.id,
    rawPath: uploadRawPath(meta.id),
    transcript: meta.transcript,
    displayText: meta.display_text,
    editPlan: { broll_moments: [], emphasis_words: [], beats: [] },
    hook: hookOf(meta.display_text),
    cta: ctaOf(meta.display_text),
    format: "story",
    styleKit,
    captionStyle: kit.caption_style,
    brandColour: kit.highlight,
    captionRenderer,
    sceneRenderer: "remotion",
    aiLabel: false,
    watermark: false,
    plainScreen: true,
    brollKeywords: [],
  };
}

/** Longer than this, the director is asked stretch by stretch (it answers at most 12 parts). */
const DIRECT_WHOLE_S = 70;
const DIRECT_STRETCH_S = 45;

/** Splits the words into stretches of about DIRECT_STRETCH_S, ending on a sentence where it can. */
export function stretchesOf(text: string, durationS: number): string[] {
  const words = text.trim().split(/\s+/);
  const per = Math.max(20, Math.round((words.length * DIRECT_STRETCH_S) / durationS));
  const out: string[][] = [[]];
  for (const word of words) {
    const current = out.at(-1)!;
    current.push(word);
    if ((current.length >= per && ENDS.test(word)) || current.length >= Math.round(per * 1.3)) out.push([]);
  }
  const last = out.at(-1)!;
  if (out.length > 1 && last.length < per / 2) out.at(-2)!.push(...out.pop()!);
  return out.filter((s) => s.length > 0).map((s) => s.join(" "));
}

/** The same director, for videos of any length up to a few minutes. */
export function stretchingDirector(base: Director): Director {
  return {
    // Everything the base director does (the B-roll pick, Studio Pop's block choice) stays; only
    // `direct` is asked in stretches. (17 Dec 2026: only `pick` was passed on, so Upload & Edit never
    // asked Claude for the Studio Pop blocks and every video got every block in turn.)
    ...base,
    async direct(input) {
      if (input.durationS <= DIRECT_WHOLE_S) return base.direct(input);
      const stretches = stretchesOf(input.displayText, input.durationS);
      const total = input.displayText.trim().split(/\s+/).length;
      const merged: DirectorPlan = { beats: [], backups: {} };
      for (const [i, text] of stretches.entries()) {
        const share = text.split(/\s+/).length / total;
        let plan: DirectorPlan;
        try {
          plan = await base.direct({ ...input, displayText: text, hook: hookOf(text), cta: ctaOf(text), durationS: input.durationS * share });
        } catch {
          // This stretch stays on the speaker; the rest of the video is still directed.
          plan = { beats: [{ role: "story", at_words: text.split(/\s+/).slice(0, 3).join(" "), text: "", broll: "" }], backups: {} };
        }
        const beats = plan.beats.map((b) => ({ ...b }));
        // Only the whole video has an opening and a closing.
        if (i > 0 && beats[0]) beats[0].role = "story";
        if (i < stretches.length - 1 && beats.length > 1) beats.at(-1)!.role = "story";
        merged.beats.push(...beats);
        Object.assign(merged.backups, plan.backups);
      }
      return merged;
    },
  };
}
