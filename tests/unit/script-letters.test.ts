import { describe, expect, it, vi } from "vitest";
import { alignWords } from "@/lib/captions";
import { compareTranscript, type KeyTerm } from "@/lib/qa/audio-checks";
import { inHeardLetters } from "@/lib/qa/audio-gate";
import { nativeScriptOf, sameUrduWord } from "@/lib/qa/script-letters";
import { headlineText, popScale, statShown } from "@/lib/style-kits";
import { withoutConditions } from "@/lib/remotion-bundle";
import type { Transcript } from "@/lib/stt";

const heard = (text: string) => text.split(" ").map((t, i) => ({ text: t, start_s: i, end_s: i + 0.5 }));
const transcript = (text: string): Transcript => ({ language: "ur", duration_s: text.split(" ").length, words: heard(text) });
const brand = {} as Parameters<typeof inHeardLetters>[1];

describe("nativeScriptOf", () => {
  it("tells Urdu, Hindi and Latin apart", () => {
    expect(nativeScriptOf("دو دوستوں نے BnB شروع کیا")).toBe("arabic");
    expect(nativeScriptOf("दो दोस्तों ने")).toBe("devanagari");
    expect(nativeScriptOf("do doston ne")).toBeNull();
    expect(nativeScriptOf("2007")).toBeNull();
  });
});

describe("sameUrduWord", () => {
  it("forgives long-vowel spellings, not a different word", () => {
    expect(sameUrduWord("رینٹ", "رنٹ")).toBe(true); // rent, with and without the vowel
    expect(sameUrduWord("زین", "جین")).toBe(false); // zain / jain
    expect(sameUrduWord("کی", "کا")).toBe(false); // short words stay strict
    expect(sameUrduWord("rent", "rant")).toBe(false);
  });
});

describe("comparing a Roman Urdu script with Urdu speech-to-text", () => {
  const terms: KeyTerm[] = [{ written: "Zain", kind: "person", sayAs: null }];

  it("writes the script in the heard letters first, then compares", async () => {
    const run = vi.fn().mockResolvedValue({ items: ["آپ", "کا", "بھائی", "زین", "زین"] });
    const said = "آپ کا بھائی زين"; // Arabic yeh: the same word as زین
    const out = await inHeardLetters({ reference: "aap ka bhai Zain", heard: said, terms }, brand, run);
    expect(run).toHaveBeenCalledWith("native_script", { brand, input: { script: "arabic", items: ["aap", "ka", "bhai", "Zain", "Zain"] } });
    const result = compareTranscript({ reference: out.reference, heard: heard(said), terms: out.terms });
    expect(result.wer).toBe(0);
    expect(result.mismatches).toEqual([]);
  });

  it("still reports a wrong name, under its written spelling", async () => {
    const run = vi.fn().mockResolvedValue({ items: ["آپ", "کا", "بھائی", "زین", "زین"] });
    const said = "آپ کا بھائی جین";
    const out = await inHeardLetters({ reference: "aap ka bhai Zain", heard: said, terms }, brand, run);
    const result = compareTranscript({ reference: out.reference, heard: heard(said), terms: out.terms });
    expect(result.mismatches.map((m) => m.term.written)).toEqual(["Zain"]);
  });

  it("asks nothing when the transcript is already in Latin letters", async () => {
    const run = vi.fn();
    const out = await inHeardLetters({ reference: "aap ka bhai", heard: "aap ka bhai", terms }, brand, run);
    expect(run).not.toHaveBeenCalled();
    expect(out.reference).toBe("aap ka bhai");
  });

  it("refuses an answer with the wrong number of words", async () => {
    const run = vi.fn().mockResolvedValue({ items: ["آپ"] });
    await expect(inHeardLetters({ reference: "aap ka", heard: "آپ کا", terms: [] }, brand, run)).rejects.toThrow(/spoken language/);
  });
});

describe("comparing a Roman Urdu script with Hindi speech-to-text (owner, 8 Dec 2026: the voice speaks Hindi)", () => {
  const terms: KeyTerm[] = [{ written: "Zain", kind: "person", sayAs: null }];

  it("asks for Hindi letters when speech-to-text wrote Hindi, and forgives dots and vowel spellings", async () => {
    // Our Urdu-style answer uses the dotted letters; speech-to-text often leaves the dots out.
    const run = vi.fn().mockResolvedValue({ items: ["ये", "बिज़नेस", "के", "लिए", "ज़रूरी", "है", "ज़ैन", "ज़ैन"] });
    const said = "ये बिजनेस के लिये जरूरी है जैन";
    const out = await inHeardLetters({ reference: "ye business ke liye zaroori hai Zain", heard: said, terms }, brand, run);
    expect(run).toHaveBeenCalledWith("native_script", {
      brand,
      input: { script: "devanagari", items: ["ye", "business", "ke", "liye", "zaroori", "hai", "Zain", "Zain"] },
    });
    const result = compareTranscript({ reference: out.reference, heard: heard(said), terms: out.terms });
    expect(result.wer).toBe(0);
    expect(result.mismatches).toEqual([]);
  });

  it("still reports a different word", async () => {
    const run = vi.fn().mockResolvedValue({ items: ["मैं", "ज़ैन", "हूँ", "ज़ैन"] });
    const said = "मैं रैन हूँ";
    const out = await inHeardLetters({ reference: "main Zain hoon", heard: said, terms }, brand, run);
    const result = compareTranscript({ reference: out.reference, heard: heard(said), terms: out.terms });
    expect(result.wer).toBeGreaterThan(0);
    expect(result.mismatches.map((m) => m.term.written)).toEqual(["Zain"]);
  });
});

describe("caption times from another alphabet", () => {
  it("Roman captions over a Hindi transcript share its times in order", () => {
    const words = alignWords("ye business hai", transcript("ये बिजनेस है"));
    expect(words.map((w) => [w.text, w.start_s, w.end_s])).toEqual([["ye", 0, 0.5], ["business", 1, 1.5], ["hai", 2, 2.5]]);
  });

  it("pairs one to one when the word counts match", () => {
    const words = alignWords("aap ka bhai", transcript("آپ کا بھائی"));
    expect(words.map((w) => [w.text, w.start_s, w.end_s, w.source])).toEqual([
      ["aap", 0, 0.5, "substituted"], ["ka", 1, 1.5, "substituted"], ["bhai", 2, 2.5, "substituted"],
    ]);
  });

  it("keeps the spoken order and never overlaps when two heard times cross", () => {
    const crossed: Transcript = {
      language: "ur",
      duration_s: 6,
      words: [
        { text: "تھے", start_s: 4.92, end_s: 5.08 },
        { text: "انہوں", start_s: 4.8, end_s: 5.76 },
      ],
    };
    expect(alignWords("the. Unhon", crossed).map((w) => [w.text, w.start_s, w.end_s, w.source])).toEqual([
      ["the.", 4.92, 5.08, "substituted"],
      ["Unhon", 5.08, 5.76, "shared"],
    ]);
  });

  it("shares the time in order when the counts differ", () => {
    const words = alignWords("Air BnB shuru kiya", transcript("ایئربیانبی شروع کیا"));
    expect(words.map((w) => w.text)).toEqual(["Air", "BnB", "shuru", "kiya"]);
    expect(words[0]!.start_s).toBe(0);
    expect(words.at(-1)!.end_s).toBe(2.5);
    words.forEach((w, i) => {
      expect(w.source).toBe("shared");
      expect(w.end_s).toBeGreaterThanOrEqual(w.start_s);
      if (i > 0) expect(w.start_s).toBeGreaterThanOrEqual(words[i - 1]!.start_s);
    });
  });
});

describe("scene text helpers", () => {
  it("counts numbers up but shows years as they are", () => {
    expect(statShown("2007", 0.2)).toBe("2007");
    expect(statShown("100", 0.5)).toBe("50");
    expect(statShown("100", 1)).toBe("100");
  });

  it("shortens a long opening line", () => {
    expect(headlineText("one two three")).toBe("one two three");
    expect(headlineText("one two three four five six seven eight")).toBe("one two three four five six seven…");
  });

  it("pops long words less, so neighbours never touch", () => {
    expect(popScale(1.2, 3)).toBeCloseTo(1.2);
    expect(popScale(1.2, 12)).toBeCloseTo(1 + 0.2 / 3);
  });
});

describe("withoutConditions", () => {
  it("drops every export condition and keeps the rest", () => {
    expect(withoutConditions("--conditions=react-server --max-old-space-size=4096")).toBe("--max-old-space-size=4096");
    expect(withoutConditions("--conditions react-server -C other")).toBe("");
    expect(withoutConditions(undefined)).toBe("");
  });
});
