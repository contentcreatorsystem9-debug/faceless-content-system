// Numbers SAID in words in Roman Urdu / Hindi captions ("ikkees", "do hazaar", "pachaas percent")
// turned into digits for the screen (17 Dec 2026: Studio Pop showed the word "IKTEES" in giant
// letters instead of a number, because only digits counted as a number). Captions keep the words;
// only the big number on screen uses the digits. Pure.

// 11–99 have their own words, so one word is clearly a number. 1–10 are also everyday words
// ("do" = give, "saat" = with, "nau" = new) and count only before sau / hazaar / lakh / crore.
const SMALL = ["ek", "do", "teen", "chaar", "paanch", "chhe", "saat", "aath", "nau", "das"];
const TEENS_UP: Record<number, string[]> = {
  11: ["gyarah", "gyaara"], 12: ["barah", "baara"], 13: ["terah", "tera"], 14: ["chaudah", "chauda"], 15: ["pandrah", "pandra"],
  16: ["solah", "sola"], 17: ["satrah", "satra"], 18: ["atharah", "athara"], 19: ["unnees", "unees"], 20: ["bees"],
  21: ["ikkees", "ekkees"], 22: ["baees", "bais"], 23: ["teyees", "teis"], 24: ["chaubees"], 25: ["pachchees", "pachees"],
  26: ["chhabbees"], 27: ["sattaees", "satais"], 28: ["athaees", "athais"], 29: ["unatees", "untees"], 30: ["tees"],
  31: ["iktees", "ektees"], 32: ["battees"], 33: ["taintees", "tetees"], 34: ["chauntees"], 35: ["paintees"],
  36: ["chhattees"], 37: ["saintees"], 38: ["artees", "adtees"], 39: ["untaalees"], 40: ["chaalees"],
  41: ["iktaalees"], 42: ["bayaalees"], 43: ["taintaalees"], 44: ["chavaalees", "chawalees"], 45: ["paintaalees"],
  46: ["chhiyaalees"], 47: ["saintaalees"], 48: ["artaalees", "adtaalees"], 49: ["unchaas"], 50: ["pachaas"],
  51: ["ikyaavan"], 52: ["baavan"], 53: ["tirpan"], 54: ["chauvan", "chauwan"], 55: ["pachpan"],
  56: ["chhappan"], 57: ["sattaavan"], 58: ["atthaavan"], 59: ["unsath"], 61: ["iksath"],
  62: ["baasath"], 63: ["tirsath"], 64: ["chaunsath"], 65: ["painsath"], 66: ["chhiyaasath"],
  67: ["sarsath"], 68: ["arsath", "adsath"], 69: ["unhattar"], 70: ["sattar"], 71: ["ikhattar"],
  72: ["bahattar"], 73: ["tihattar"], 74: ["chauhattar"], 75: ["pachhattar"], 76: ["chhihattar"],
  77: ["sathattar"], 78: ["athattar"], 79: ["unaasi"], 80: ["assi"], 81: ["ikyaasi"],
  82: ["bayaasi"], 83: ["tiraasi"], 84: ["chauraasi"], 85: ["pachaasi"], 86: ["chhiyaasi"],
  87: ["sattaasi"], 88: ["atthaasi"], 89: ["nawaasi"], 90: ["nabbe", "nawe"], 91: ["ikyaanave"],
  92: ["baanave"], 93: ["tiraanave"], 94: ["chauraanave"], 95: ["pachaanave"], 96: ["chhiyaanave"],
  97: ["sattaanave"], 98: ["atthaanave"], 99: ["ninyaanave", "ninanve"],
};
// 60 "saath" is left out on purpose: it is far more often "saath" = together / with.
const MULTIPLIERS: Record<string, number> = { sau: 100, hazaar: 1_000, lakh: 100_000, crore: 10_000_000, karor: 10_000_000, karod: 10_000_000 };
const PERCENT = new Set(["percent", "fisad", "feesad", "pratishat"]);
/** English words that would read as a number word after spelling is loosened. */
const NOT_NUMBERS = new Set(["this", "these", "those", "base", "bias", "teas", "tease"]);

/** Spelling loosened so ikkees / ikees / ekkis / ikkis all match: no h, i = e, w = v, no doubled letters. */
function key(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/h/g, "")
    .replace(/i/g, "e")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");
}

const BIG = new Map<string, number>();
for (const [n, words] of Object.entries(TEENS_UP)) for (const w of words) BIG.set(key(w), Number(n));
const SMALL_KEYS = new Map(SMALL.map((w, i) => [key(w), i + 1]));
const MULT_KEYS = new Map(Object.entries(MULTIPLIERS).map(([w, n]) => [key(w), n]));

const bare = (w: string) => w.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");

/**
 * Number words that are far more often everyday words: "bara" (big; = 12 "barah"), "tera" (your;
 * = 13 "terah"), "sola" (= 16). 18 Dec 2026: "ek bara design conference" came out as a giant "12".
 * They count only right before a multiplier, a percent or a counting word ("barah saal").
 */
const EVERYDAY = new Set(["bara", "tera", "sola"].map(key));
const COUNTED = new Set(
  [
    "saal", "sal", "din", "dinon", "mahine", "mahina", "hafte", "hafta", "ghante", "ghanta", "minute", "minat", "second", "seconds",
    "baje", "log", "logon", "bande", "aadmi", "rupay", "rupaye", "rupees", "rupee", "dollar", "dollars", "guna", "years", "months",
    "days", "hours", "weeks", "steps", "tips", "tareeqe", "cheezein", "clients", "customers", "guests", "dost", "doston",
  ].map(key),
);

/** The value of one word that is clearly a number on its own (11–99), or undefined. */
function bigWord(word: string, next?: string): number | undefined {
  const b = bare(word);
  if (!b || NOT_NUMBERS.has(b)) return undefined;
  const value = BIG.get(key(b));
  if (value === undefined || !EVERYDAY.has(key(b))) return value;
  const n = next ? key(bare(next)) : "";
  return MULT_KEYS.has(n) || COUNTED.has(n) || PERCENT.has(bare(next ?? "")) ? value : undefined;
}

/** The value of a number word (1–99) at this place, or undefined. */
function valueAt(words: string[], i: number): number | undefined {
  const w = words[i];
  if (!w) return undefined;
  return bigWord(w, words[i + 1]) ?? SMALL_KEYS.get(key(bare(w)));
}

/**
 * The first number said in words in this text, as digits ("21", "2000", "50%"), or undefined.
 * "ikkees" → 21; "do hazaar" → 2000; "do hazaar saat" → 2007; "ek sau bees" → 120;
 * "pachaas percent" → "50%". 1–10 alone are not numbers.
 */
export function spokenNumber(text: string): string | undefined {
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const head = valueAt(words, i);
    if (head === undefined) continue;
    const multAt = (j: number) => (words[j] ? MULT_KEYS.get(key(bare(words[j]!))) : undefined);
    let mult = multAt(i + 1);
    if (head <= 10 && !mult) continue;
    let value = head * (mult ?? 1);
    let j = i + (mult ? 2 : 1);
    // What is added after a multiplier: "do hazaar SAAT" (2007), "do hazaar TEEN SAU BEES" (2320).
    while (mult) {
      const n = valueAt(words, j);
      if (n === undefined) break;
      const smaller = multAt(j + 1);
      if (smaller && smaller < mult) {
        value += n * smaller;
        mult = smaller;
        j += 2;
        continue;
      }
      if (n < mult) {
        value += n;
        j += 1;
      }
      break;
    }
    const after = words[j];
    return `${value}${after && PERCENT.has(bare(after)) ? "%" : ""}`;
  }
  return undefined;
}
