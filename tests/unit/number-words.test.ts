import { describe, expect, it } from "vitest";
import { spokenNumber } from "@/lib/number-words";
import { applyStudioRules, numberIn, type StudioPartInput } from "@/lib/studio-director";

describe("Studio Pop blocks only with meaning (17 Dec 2026)", () => {
  it("the search bar needs a line that asks to type or comment; a chart card needs growth", () => {
    const parts: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Nike jo aaj billions ka empire hai", clips: 0 },
      { n: 2, role: "point", line: "woh maa Michael Jordan ki maa thi", clips: 0 },
      { n: 3, role: "point", line: "neeche comment mein NIKE likhein", clips: 0 },
      { n: 4, role: "cta", line: "is ki maa ne is ko bohot samjhaya", clips: 0 },
    ];
    const out = applyStudioRules(parts, [
      { n: 1, block: "big_word", big: "Nike", card: "chart" },
      { n: 2, block: "search_bar", big: "Michael", card: "chart" },
      { n: 3, block: "search_bar", big: "comment" },
      { n: 4, block: "search_bar", big: "samjhaya" },
    ]);
    expect(out.parts.map((p) => p.block)).toEqual(["big_word", expect.not.stringMatching("search_bar"), "search_bar", expect.not.stringMatching("search_bar")]);
    expect(out.parts[0]!.card).toBe("none");
    expect(applyStudioRules([{ ...parts[0]!, line: "sales double ho gayi" }], [{ n: 1, block: "big_word", big: "sales", card: "chart" }]).parts[0]!.card).toBe("chart");
  });
});

describe("numbers said in Roman Urdu words", () => {
  it("reads 11–99 in any usual spelling, and sau / hazaar / lakh / crore after a number", () => {
    for (const w of ["ikkees", "ikees", "ekkis", "Ikkees,"]) expect(spokenNumber(`beta ${w} saal ka tha`)).toBe("21");
    expect(spokenNumber("woh iktees saal ka tha")).toBe("31");
    expect(spokenNumber("sirf do hazaar rupay")).toBe("2000");
    expect(spokenNumber("paanch lakh log")).toBe("500000");
    expect(spokenNumber("pachaas percent log")).toBe("50%");
    expect(spokenNumber("chaalees din mein")).toBe("40");
  });

  it("never turns everyday words into numbers", () => {
    for (const line of ["mujhe do", "mere saath chalo", "nau din ka naya kaam", "this is ek video", "ek do teen"]) {
      expect(spokenNumber(line), line).toBeUndefined();
    }
  });

  it("Studio Pop shows a said number as digits, on the number screen and as a big word", () => {
    expect(numberIn("jis ka beta ikkees saal ka bhi nahi tha")).toBe("21");
    expect(numberIn("2007 mein")).toBe("2007");
    const parts: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Nike jo aaj billions ka empire hai", clips: 0 },
      { n: 2, role: "point", line: "jis ka beta ikkees saal ka bhi nahi tha", clips: 0 },
      { n: 3, role: "point", line: "us ne ikkees saal mein sab badal diya", clips: 2 },
    ];
    const rules = applyStudioRules(parts, null);
    expect(rules.parts[1]).toMatchObject({ block: "number", big: "21" });
    // Claude picked the number WORD as a big word on a picture block: the screen still shows digits.
    const ai = applyStudioRules(parts, [
      { n: 1, block: "big_word", big: "empire" },
      { n: 2, block: "number" },
      { n: 3, block: "wall", big: "ikkees" },
    ]);
    expect(ai.parts[2]).toMatchObject({ block: "wall", big: "21" });
  });

  it("adds what follows hazaar / sau, and never reads 'bara' (big) or 'tera' (your) as 12 / 13 (18 Dec 2026)", () => {
    expect(spokenNumber("do hazaar saath San Francisco")).toBe("2007");
    expect(spokenNumber("do hazaar saat mein")).toBe("2007");
    expect(spokenNumber("do hazaar bees tak")).toBe("2020");
    expect(spokenNumber("ek sau bees log")).toBe("120");
    expect(spokenNumber("do hazaar teen sau bees")).toBe("2320");
    expect(spokenNumber("do hazaar log aaye")).toBe("2000");
    expect(spokenNumber("isi hafte shehar mein ek bara design conference tha")).toBeUndefined();
    expect(spokenNumber("yeh tera kaam hai")).toBeUndefined();
    expect(spokenNumber("woh barah saal ka tha")).toBe("12");
    expect(spokenNumber("bara hazaar rupay")).toBe("12000");
  });
});
