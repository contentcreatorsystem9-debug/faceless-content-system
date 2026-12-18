// Sample Claude answers for MOCK_CLAUDE=true. They cost nothing and make no
// network calls, but they follow the brand's rules (offers in the call to
// action, no banned words, the exact dates and time limit asked for), so the
// code after them is really tested. Same input → same answer, every time.
import type { StudioBlock } from "@/lib/studio-blocks";
import type {
  BrandProfileOutput,
  PlanOutput,
  PronunciationOutput,
  ScriptOutput,
  ScriptQaOutput,
} from "@/lib/ai-schemas";
import { firstSentence } from "@/lib/qa/script-checks";

/**
 * Test-only switch for mock mode, so the Gate 1 rewrite path can be exercised
 * without spending anything:
 * - "good" (default): drafts that pass;
 * - "bad_first_draft": the first draft breaks the rules, the rewrite fixes it;
 * - "always_bad": the first draft and the rewrite both break the rules.
 */
export type MockScenario = "good" | "bad_first_draft" | "always_bad";

export type MockBrand = {
  name: string;
  niche: string | null;
  audience: string | null;
  offers: string | null;
  tone: string | null;
  sound_answers: Record<string, string>;
  banned_words: string[];
  words_per_second: number;
  samples?: string | null;
  profile_md?: string | null;
};

const NICHE_PILLARS: Record<string, string[]> = {
  coach: ["Mindset shifts", "Small daily habits", "Client wins", "Myths I disagree with", "Behind the sessions"],
  lawyer: ["Know your rights", "Common legal mistakes", "Myths about the law", "Case lessons", "When to call a lawyer"],
  consultant: ["Costly mistakes", "Simple frameworks", "Industry myths", "Client stories", "Quick wins"],
  founder: ["Building in public", "Lessons from failure", "Team and hiring", "Money and growth", "Founder habits"],
  freelancer: ["Finding clients", "Pricing your work", "Process and tools", "Client stories", "Freelance life"],
  agency: ["Campaign breakdowns", "Common mistakes", "Tools we use", "Client results", "Behind the scenes"],
  real_estate: ["Buying basics", "Area guides", "Money and loans", "Common mistakes", "Property tours"],
  doctor: ["Everyday health myths", "When to see a doctor", "Prevention habits", "Clinic life", "Patient questions"],
  business_story: ["How it started", "Hard lessons", "Customer stories", "Behind the scenes", "What's next"],
};
const DEFAULT_PILLARS = ["Common mistakes", "Quick tips", "Stories", "Myths", "Questions I get"];

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Removes banned words (whole words, any case) and tidies the spaces left behind. */
export function removeBannedWords(text: string, banned: string[]): string {
  let out = text;
  for (const word of banned) {
    if (!word.trim()) continue;
    out = out.replace(new RegExp(`\\b${escape(word.trim())}\\b`, "gi"), "");
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?])/g, "$1").trim();
}

function clean<T>(value: T, banned: string[]): T {
  if (typeof value === "string") return removeBannedWords(value, banned) as T;
  if (Array.isArray(value)) return value.map((item) => clean(item, banned)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item, banned)])) as T;
  }
  return value;
}

/** The first offer's name, without its price: "Online consultation for Rs 2,999" → "Online consultation". */
export function mainOffer(offers: string | null): string {
  const first = (offers ?? "").split(/[,\n;]/)[0]?.trim() ?? "";
  const name = first.split(/\s+(?:for|at|@|-|–)\s+/i)[0]?.trim();
  return name || "free call";
}

/** The first offer as written, starting lower case: "Online consultation for Rs 2,999" → "online consultation for Rs 2,999". */
export function firstOffer(offers: string | null): string {
  const first = (offers ?? "").split(/[\n;]/)[0]?.split(/,(?!\d)/)[0]?.trim() ?? "";
  return first ? first.charAt(0).toLowerCase() + first.slice(1) : "free call";
}

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const firstWords = (text: string, n: number) => words(text).slice(0, n).join(" ");
const short = (text: string | null, n: number, fallback: string) => firstWords(text ?? "", n) || fallback;

function hashtag(text: string): string | null {
  const tag = text.replace(/[^\p{L}\p{N}]/gu, "");
  return tag ? `#${tag.toLowerCase()}` : null;
}

function hashtags(brand: MockBrand, extra: string[]): string[] {
  const banned = new Set(brand.banned_words.map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
  const tags = [brand.niche ?? "", ...extra, "tips", "reels", "learn", "smallbusiness"]
    .map(hashtag)
    .filter((tag): tag is string => tag !== null && !banned.has(tag.slice(1)));
  return [...new Set(tags)].slice(0, 6);
}

export function mockBrandProfile(brand: MockBrand): BrandProfileOutput {
  const pillarNames = NICHE_PILLARS[brand.niche ?? ""] ?? DEFAULT_PILLARS;
  const audience = brand.audience ?? "their audience";
  const sound = brand.sound_answers;
  const profile = [
    `## Who they are`,
    `${brand.name} works in ${brand.niche?.replace("_", " ") ?? "their field"} and shares practical advice in short videos.`,
    ``,
    `## Who they talk to`,
    `${audience}. They want clear answers without jargon.`,
    ``,
    `## What they sell`,
    `${brand.offers ?? "Offers not given yet."}`,
    ``,
    `## How they sound`,
    `Tone: ${brand.tone ?? "friendly"}. Usually opens with "${sound.greeting ?? "Hi"}". Often says "${sound.phrases ?? "-"}". Short spoken sentences.`,
    ``,
    `## Words to avoid`,
    `Anything that sounds like "${sound.never_say ?? "hype"}", hype, or big promises.`,
    ``,
    `## Facts we may use`,
    `Only what is listed under "What they sell". None given yet beyond that.`,
  ].join("\n");
  return clean(
    {
      profile_md: profile,
      pillars: pillarNames.map((name) => ({
        name,
        description: `${name} for ${short(audience, 8, "the audience")}, leading to ${mainOffer(brand.offers)}.`,
      })),
    },
    brand.banned_words,
  );
}

export function mockPlan(brand: MockBrand, input: { slots: string[]; pillars: string[] }): PlanOutput {
  const audience = short(brand.audience, 4, "people");
  return clean(
    {
      posts: input.slots.map((date, i) => {
        const pillar = input.pillars[i % input.pillars.length];
        return {
          date,
          pillar,
          title: `${firstWords(pillar, 8)}: idea ${i + 1}`,
          hook: `What do ${audience} get wrong about ${firstWords(pillar, 5).toLowerCase()}?`,
          format: i % 3 === 2 ? ("story" as const) : ("talking" as const),
        };
      }),
    },
    brand.banned_words,
  );
}

function fitScript(brand: MockBrand, parts: { hook: string; body: string; cta: string }, maxSeconds: number, wps: number) {
  const budget = Math.floor(maxSeconds * wps);
  let hook = firstWords(parts.hook, 12);
  if (!/[.?!]$/.test(hook)) hook += "?";
  const cta = parts.cta;
  const room = Math.max(0, budget - words(hook).length - words(cta).length);
  let body = firstWords(parts.body, room);
  if (body && !/[.!?]$/.test(body)) body += ".";
  return { hook, body: body || "Here is the one thing to remember.", cta };
}

function scriptExtras(brand: MockBrand, core: { hook: string; body: string; cta: string }, pillar: string, format: string) {
  const display_text = [core.hook, core.body, core.cta].join(" ");
  const tags = hashtags(brand, [pillar]);
  const xCaption = `${core.hook} ${tags.slice(0, 3).join(" ")}`;
  return {
    ...core,
    display_text,
    captions: {
      instagram: `${core.hook}\n\n${core.cta}`,
      tiktok: `${core.hook} ${core.cta}`,
      linkedin: `${core.hook}\n\n${core.body}\n\n${core.cta}`,
      x: xCaption.length <= 280 ? xCaption : xCaption.slice(0, 280),
    },
    hashtags: tags,
    broll_keywords: [firstWords(pillar, 2).toLowerCase(), brand.niche?.replace("_", " ") ?? "office", "phone screen"],
    edit_plan: {
      broll_moments:
        format === "story"
          ? [
              { at_words: firstWords(core.body, 3) || core.hook, keyword: firstWords(pillar, 2).toLowerCase() },
              { at_words: firstWords(core.cta, 2), keyword: "phone screen" },
            ]
          : [{ at_words: firstWords(core.body, 3) || core.hook, keyword: firstWords(pillar, 2).toLowerCase() }],
      emphasis_words: words(core.hook).slice(-2),
      beats: mockBeats(core, pillar, format),
    },
  };
}

/** Sample beats: hook, one beat per body sentence (point / example or story), cta. at_words copied from the text. */
function mockBeats(core: { hook: string; body: string; cta: string }, pillar: string, format: string) {
  const sentences = core.body.split(/(?<=[.!?])\s+/).filter((s) => words(s).length > 0);
  const body = sentences.slice(0, 4).map((sentence, i) => {
    const visual = format === "story" ? i % 2 === 0 : i === 1;
    return visual
      ? { role: (format === "story" ? "story" : "example") as "story" | "example", at_words: firstWords(sentence, 3), text: "", broll: firstWords(pillar, 2).toLowerCase() }
      : { role: "point" as const, at_words: firstWords(sentence, 3), text: firstWords(sentence, 5).replace(/[.!?,]+$/, ""), broll: "" };
  });
  return [
    { role: "hook" as const, at_words: firstWords(core.hook, 3), text: "", broll: "" },
    ...body,
    { role: "cta" as const, at_words: firstWords(core.cta, 3), text: "", broll: "" },
  ];
}

type ScriptRequest = {
  title: string;
  hook: string;
  pillar: string;
  format: string;
  max_seconds: number;
  words_per_second: number;
};

export function mockScript(brand: MockBrand, input: ScriptRequest, scenario: MockScenario = "good"): ScriptOutput {
  if (scenario !== "good") return badDraft(brand, input);
  const hook = /[?.!]$/.test(input.hook.trim()) ? input.hook.trim() : `${input.hook.trim()}?`;
  const body =
    `${brand.sound_answers.greeting ?? "Hi"}. Let's talk about ${input.title.toLowerCase()}. ` +
    `Most ${short(brand.audience, 4, "people")} only hear the loud advice. ` +
    `Here is the simple version: start small, stay consistent, and ask for help early. ` +
    `${brand.sound_answers.phrases ?? ""}`.trim();
  const cta = `Book your ${firstOffer(brand.offers)} today.`;
  const core = fitScript(brand, { hook, body, cta }, input.max_seconds, input.words_per_second);
  return clean(scriptExtras(brand, core, input.pillar, input.format), brand.banned_words);
}

/** A draft that breaks the rules on purpose: long hook, banned word, made-up result, no offer in the CTA. */
function badDraft(brand: MockBrand, input: ScriptRequest): ScriptOutput {
  const banned = brand.banned_words.find((word) => word.trim());
  const core = {
    hook: "Listen carefully because this is the one simple thing that nobody in your city ever tells you.",
    body: `${banned ? `This ${banned} trick changes everything. ` : ""}9 out of 10 of my clients see results in one week.`,
    cta: "Follow for more.",
  };
  return scriptExtras(brand, core, input.pillar, input.format);
}

const NUMBER = /\d[\d,.]*/g;
const plainNumber = (n: string) => n.replace(/[,.]+$/, "").replace(/,/g, "");

/** Numbers we may say: the ones in the brand's offers, profile and samples ("2,999" → "2999"). */
function knownNumbers(brand: MockBrand): Set<string> {
  const facts = [brand.offers, brand.profile_md, brand.samples].join(" ");
  return new Set((facts.match(NUMBER) ?? []).map(plainNumber));
}

const sentences = (text: string) => text.split(/(?<=[.?!])\s+/).filter(Boolean);

/** Sentences with a number that isn't in the brand details (a made-up fact). */
function unsupportedSentences(brand: MockBrand, text: string): string[] {
  const known = knownNumbers(brand);
  return sentences(text).filter((sentence) => (sentence.match(NUMBER) ?? []).some((n) => !known.has(plainNumber(n))));
}

/** Sounds like them: the greeting or a favourite phrase is in the script. */
function soundsLikeThem(brand: MockBrand, text: string): boolean {
  const marks = [brand.sound_answers.greeting, brand.sound_answers.phrases].filter((m): m is string => Boolean(m?.trim()));
  return marks.length === 0 || marks.some((mark) => text.toLowerCase().includes(mark.trim().toLowerCase()));
}

export function mockScriptQa(
  brand: MockBrand,
  input: { script: { hook: string; body: string; cta: string; display_text: string } },
): ScriptQaOutput {
  const hookWords = words(firstSentence(input.script.display_text)).length;
  const hookOk = hookWords <= 12;
  const ctaOk = input.script.cta.toLowerCase().includes(mainOffer(brand.offers).toLowerCase());
  const madeUp = unsupportedSentences(brand, input.script.display_text);
  const issues = [
    ...(hookOk ? [] : [{ code: "hook", detail: `The first sentence has ${hookWords} words; keep it to 12.` }]),
    ...(ctaOk ? [] : [{ code: "cta", detail: `The call to action should point to "${mainOffer(brand.offers)}".` }]),
    ...madeUp.map((sentence) => ({ code: "made_up_fact", detail: `"${sentence}" is not in the brand details. Remove it.` })),
  ];
  return {
    hook_ok: hookOk,
    cta_matches_offers: ctaOk,
    no_made_up_facts: madeUp.length === 0,
    risky_claims_softened: true,
    language_matches: true,
    platform_safe: true,
    voice_score: soundsLikeThem(brand, input.script.display_text) ? 8 : 6,
    issues,
  };
}

export function mockScriptRewrite(
  brand: MockBrand,
  input: { script: ScriptOutput; max_seconds: number; words_per_second: number },
  scenario: MockScenario = "good",
): ScriptOutput {
  if (scenario === "always_bad") return input.script;
  const pillar = input.script.broll_keywords[0] ?? "tips";
  const unsupported = new Set(unsupportedSentences(brand, input.script.body));
  let body = removeBannedWords(
    sentences(input.script.body)
      .filter((sentence) => !unsupported.has(sentence))
      .join(" "),
    brand.banned_words,
  );
  const greeting = brand.sound_answers.greeting;
  if (greeting && !soundsLikeThem(brand, body)) body = `${greeting}. ${body}`.trim();
  const hook =
    words(input.script.hook).length > 12
      ? `${firstWords(input.script.hook, 10).replace(/[.,!?]+$/, "")}?`
      : input.script.hook;
  const core = fitScript(
    brand,
    { hook, body: body || "Here is the one thing to remember.", cta: `Book your ${firstOffer(brand.offers)} today.` },
    input.max_seconds,
    input.words_per_second,
  );
  return clean(scriptExtras(brand, core, pillar, "talking"), brand.banned_words);
}

/** "Ayesha" → "ay-es-ha", "CEO" → "C E O". */
export function mockRespell(word: string): string {
  if (/^[A-Z]{2,5}$/.test(word)) return word.split("").join(" ");
  const lower = word.toLowerCase();
  return lower.match(/.{1,2}/g)?.join("-") ?? lower;
}

/** Sample personal line for a client email (mock mode). Plain, warm, no facts or promises. */
export function mockEmailLine(input: { client_name: string; subject: string }): { line: string } {
  return { line: `Thanks for building this with us, ${input.client_name}. We think you will like what is waiting for you.` };
}

/** Sample direction: hook, one story or point per remaining sentence, cta; at_words copied from the text. */
export function mockSceneDirector(input: { display_text: string }) {
  const sentences = input.display_text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const beats = sentences.slice(0, 11).map((sentence, i) => {
    const at_words = sentence.split(/\s+/).slice(0, 3).join(" ");
    if (i === 0) return { role: "hook" as const, at_words, text: "", broll: "", backup: "" };
    if (i === sentences.length - 1) return { role: "cta" as const, at_words, text: "", broll: "", backup: "" };
    return i % 2 === 1
      ? { role: "story" as const, at_words, text: "", broll: "person working at desk", backup: "office desk" }
      : { role: "point" as const, at_words, text: sentence.split(/\s+/).slice(0, 4).join(" ").replace(/[.!?,]+$/, ""), broll: "", backup: "" };
  });
  // A one-sentence script still has a hook and a cta.
  if (beats.length === 1) beats.push({ role: "cta" as const, at_words: beats[0]!.at_words, text: "", broll: "", backup: "" });
  return { beats };
}

/**
 * Sample Studio Pop direction: the hook on a big word, the ask on the follow bar, and the middle
 * parts taking turns by what they have (clips, a number); words copied from each line.
 */
export function mockStudioDirector(input: {
  parts: { n: number; role: "hook" | "point" | "cta"; line: string; clips: number; has_number: boolean; says_follow: boolean }[];
}) {
  const turns = ["reels", "wall", "phone"] as const;
  const plain = ["cards", "search_bar", "kinetic"] as const;
  let rich = 0;
  let calm = 0;
  return {
    parts: input.parts.map((p) => {
      const words = p.line.replace(/[.!?,]/g, "").split(/\s+/).filter(Boolean);
      const longest = [...words].sort((a, b) => b.length - a.length)[0] ?? "";
      const block: StudioBlock =
        p.role === "hook" ? "big_word"
        : p.role === "cta" ? (p.says_follow ? "follow" : "search_bar")
        : p.has_number ? "number"
        : p.clips >= 2 ? turns[rich++ % turns.length]!
        : p.clips === 1 ? "photos"
        : plain[calm++ % plain.length]!;
      // Sample names: two Capitalised words in a row (not the first word of the line).
      const names = [...p.line.matchAll(/(?<=\s)([A-Z][a-z]+ [A-Z][a-z]+)/g)].map((m) => m[1]!).slice(0, 2);
      return { n: p.n, block, big: longest, label: words.slice(0, 3).join(" "), sticker: "", card: "none" as const, names, place: "", mood: "" as const };
    }),
  };
}

/** Sample reading: "scene 3" in the comment (else the second scene) gets a different clip. */
export function mockRevisionNotes(input: { comment: string; scenes: { n: number }[] }) {
  const asked = Number(input.comment.match(/scene\s*(\d+)/i)?.[1] ?? 2);
  const scene = input.scenes.some((s) => s.n === asked) ? asked : input.scenes[0]!.n;
  return {
    changes: [{ scene, action: "new_clip" as const, search: "office desk", text: "" }],
    summary: `Scene ${scene} ki clip badlegi.`,
    cannot: "",
  };
}

export function mockBrollPick() {
  return { fits: [1, 2, 3], reason: "Sample answer." };
}

/** Mock mode never needs it (the mock transcripts are in Latin letters): the words come back unchanged. */
export function mockNativeScript(input: { items: string[] }): { items: string[] } {
  return { items: [...input.items] };
}

export function mockRomanWords(input: { words: string[] }): { words: string[] } {
  return { words: [...input.words] };
}

export function mockPronunciation(input: { words: string[] }): PronunciationOutput {
  return { suggestions: input.words.map((written) => ({ written, say_as: mockRespell(written) })) };
}
