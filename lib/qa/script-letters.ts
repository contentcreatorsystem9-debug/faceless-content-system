// Which letters a text is written in (2 Dec 2026). Our Roman Urdu and Hinglish scripts are in
// Latin letters, but speech-to-text writes Urdu speech in Arabic letters and Hindi speech in
// Devanagari, so comparing them as they are gave a 100% word error rate on every such video.

export type NativeScript = "arabic" | "devanagari";

const ARABIC = /\p{Script=Arabic}/gu;
const DEVANAGARI = /\p{Script=Devanagari}/gu;
const LATIN = /\p{Script=Latin}/gu;

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;

/** "arabic" or "devanagari" when most letters of `text` are in it; null for Latin (or no letters). */
export function nativeScriptOf(text: string): NativeScript | null {
  const latin = count(text, LATIN);
  const arabic = count(text, ARABIC);
  const devanagari = count(text, DEVANAGARI);
  if (arabic > latin && arabic >= devanagari) return "arabic";
  if (devanagari > latin) return "devanagari";
  return null;
}

/**
 * The same Urdu word spelled with different long vowels (an English loan has no fixed spelling:
 * "rent" is written with or without the vowel letter). Only the consonants must agree, and there
 * must be at least two of them, so short words still have to be identical.
 */
export function sameUrduWord(a: string, b: string): boolean {
  const skeleton = (word: string) => word.replace(/(?!^)[\u0627\u0622\u0648\u06CC\u06C1]/g, "");
  if (a === b) return true;
  if (!/\p{Script=Arabic}/u.test(a)) return false;
  const bare = skeleton(a);
  return bare.length >= 2 && bare === skeleton(b);
}

/** One spelling for letters that Urdu typing and speech-to-text mix freely (marks are already gone). */
export function foldArabicLetters(text: string): string {
  return text
    .replace(/[\u064A\u0649\u06D2]/g, "\u06CC") // yeh forms and bari ye -> farsi yeh
    .replace(/\u0643/g, "\u06A9") // arabic kaf -> keheh
    .replace(/[\u0647\u06BE\u0629\u06C3]/g, "\u06C1") // heh forms -> heh goal
    .replace(/\u06BA/g, "\u0646") // noon ghunna -> noon
    .replace(/\u0621|\u200C|\u200D|\u0640/g, ""); // lone hamza, joiners, tatweel
}

/**
 * One spelling for Hindi words that are written two ways (owner, 8 Dec 2026: the voice speaks
 * Hindi, so speech-to-text may answer in Devanagari): "liye" / "lie" (लिये / लिए), "gaye" / "gae",
 * "nayi" / "nai". Run BEFORE the vowel signs are removed. The dotted letters (ज़ / ज) and the vowel
 * signs need nothing here: speechTokens drops every mark after splitting letters apart (NFKD).
 */
export function foldDevanagariLetters(text: string): string {
  return text
    .replace(/(?<=[ऀ-ॿ])ये/g, "ए") // ये after a letter -> ए
    .replace(/(?<=[ऀ-ॿ])यी/g, "ई"); // यी after a letter -> ई
}
