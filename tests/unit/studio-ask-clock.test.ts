import { describe, expect, it } from "vitest";
import { applyStudioRules, askWordIn, type StudioPartInput } from "@/lib/studio-director";
import { CLOCK_HOLD_MIN_S, CLOCK_ROUND_S, REELS_MIN_S, clockFly, layoutStudio, type StudioLayoutPart } from "@/lib/studio-layout";
import { FACE_REF } from "@/lib/templates";

const words = (line: string, from: number, step: number) =>
  line.split(" ").map((text, i) => ({ text, start_s: from + i * step, end_s: from + i * step + step * 0.9 }));

describe("the ask word is the big word (owner, 19 Dec 2026)", () => {
  it("finds follow / subscribe always and share / like / comment / save only in an ask", () => {
    expect(askWordIn("Aise aur tips ke liye follow karein")).toBe("follow");
    expect(askWordIn("channel ko subscribe kar dein")).toBe("subscribe");
    expect(askWordIn("video ko like aur share zaroor karein")).toBe("like");
    expect(askWordIn("apne doston ke saath share karo")).toBe("share");
    expect(askWordIn("like, share aur follow")).toBe("like");
    expect(askWordIn("unka market share bara hai")).toBeUndefined();
    expect(askWordIn("I like it a lot")).toBeUndefined();
    expect(askWordIn("neeche comment mein NIKE likhein")).toBeUndefined();
  });

  it("the rules make the ask word the part's big word, whatever the director chose", () => {
    const parts: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Airbnb ki kahani suno", clips: 0 },
      { n: 2, role: "point", line: "rent ke paise nahi the", clips: 0 },
      { n: 3, role: "cta", line: "aise aur kahaniyon ke liye follow karein", clips: 0 },
    ];
    const out = applyStudioRules(parts, [
      { n: 1, block: "big_word", big: "Airbnb" },
      { n: 2, block: "big_word", big: "rent" },
      { n: 3, block: "follow", big: "kahaniyon" },
    ]);
    expect(out.parts[2]).toMatchObject({ block: "follow", big: "follow" });
    expect(askWordIn("Follow karein")).toBe("Follow");
    expect(out.parts[0]!.big).toBe("Airbnb");
  });

  it("the follow part's ask word lands big and behind the head with the cut-out", () => {
    const line = "aise aur kahaniyon ke liye follow karein";
    const part: StudioLayoutPart = { n: 1, role: "cta", start_s: 0, end_s: 4, words: words(line, 0, 0.45), choice: { n: 1, block: "follow", big: "follow", card: "none" }, media: [] };
    const out = layoutStudio({ parts: [part], face: FACE_REF, cutout: true, followText: "follow", seed: "f", followAt: 2.25 });
    const big = out.beats[0]!.els.find((e) => e.kind === "big");
    expect(big).toMatchObject({ text: "FOLLOW", behind: true });
    expect(big!.at).toBeCloseTo(2.25, 3);
    expect(big?.kind === "big" ? big.size : 0).toBeGreaterThanOrEqual(150);
  });
});

describe("the clock cards turn as the scene allows (owner, 19 Dec 2026)", () => {
  it("a short part turns them part of the way and leaves time to stay; a long one goes a whole round", () => {
    expect(clockFly(4.5, 5)).toBe(CLOCK_ROUND_S);
    const short = clockFly(1.6, 2);
    expect(short).toBeLessThan(CLOCK_ROUND_S);
    expect(1.6 - short).toBeGreaterThanOrEqual(CLOCK_HOLD_MIN_S - 0.001);
  });

  for (const d of [REELS_MIN_S + 0.2, 2.2, 3, 5]) {
    it(`every card stops before a ${d} s part ends and stays at least ${CLOCK_HOLD_MIN_S} s`, () => {
      const line = "ye sab photos dekho yahan pe";
      const part: StudioLayoutPart = { n: 2, role: "point", start_s: 3, end_s: 3 + d, words: words(line, 3, d / 7), choice: { n: 2, block: "phone", card: "none" }, media: ["a", "b", "c", "d"] };
      const hook: StudioLayoutPart = { n: 1, role: "hook", start_s: 0, end_s: 3, words: words("suno ye kahani", 0, 0.8), choice: { n: 1, block: "big_word", big: "kahani", card: "none" }, media: [] };
      const out = layoutStudio({ parts: [hook, part], face: FACE_REF, cutout: false, followText: "follow", seed: "c" });
      const reels = out.beats[1]!.els.find((e) => e.kind === "reels");
      expect(reels?.kind).toBe("reels");
      if (reels?.kind !== "reels") return;
      for (const it of reels.items) {
        expect(it.at + it.fly!).toBeLessThanOrEqual(3 + d - CLOCK_HOLD_MIN_S + 0.011);
        expect(it.turn!).toBeCloseTo(it.fly! / CLOCK_ROUND_S, 1);
        if (d >= 5) expect(it.turn).toBe(1);
      }
    });
  }
});
