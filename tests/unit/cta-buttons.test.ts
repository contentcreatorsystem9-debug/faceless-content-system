// Follow / subscribe / comment / share buttons (owner, 3 Dec 2026).
import { describe, expect, it } from "vitest";
import { ctaButtons } from "@/lib/cta-buttons";
import { sfxCues } from "@/lib/sfx";

/** One word every half second. */
const spoken = (text: string) => text.split(" ").map((word, i) => ({ text: word, start_s: i * 0.5 }));

describe("which buttons show, and when", () => {
  it("shows a button for each ask, clicked in the order said", () => {
    const words = spoken("Ye tip yaad rakhein. Like karein, comment karein, share karein aur follow karein.");
    const [group, ...rest] = ctaButtons(words, "Comment karein, share karein aur follow karein.", 12);
    expect(rest).toEqual([]);
    expect(group!.clicks.map((c) => c.action)).toEqual(["comment", "share", "follow"]);
    expect(group!.start_s).toBeLessThan(group!.clicks[0]!.at_s);
    expect(group!.end_s).toBeGreaterThan(group!.clicks.at(-1)!.at_s);
    group!.clicks.slice(1).forEach((click, i) => expect(click.at_s - group!.clicks[i]!.at_s).toBeGreaterThanOrEqual(0.5));
  });

  it("ignores the same words when nothing is asked of the viewer", () => {
    const words = spoken("I follow a simple routine and the market share kept growing every single year since then ok bye now.");
    expect(ctaButtons(words, "Bye now.", 20)).toEqual([]);
  });

  it("counts an ask in the middle, and a bare word in the closing ask", () => {
    const words = spoken("Comment mein batayein ap ka tajurba. Phir hum aagey barhtay hain aur dekhtay hain kya hota hai. Subscribe!");
    const groups = ctaButtons(words, "Subscribe!", 30);
    expect(groups.map((g) => g.clicks.map((c) => c.action))).toEqual([["comment"], ["subscribe"]]);
  });

  it("never runs past the end of the video", () => {
    const [group] = ctaButtons(spoken("Please follow me"), "Please follow me", 1.9);
    expect(group!.end_s).toBeLessThanOrEqual(1.9);
  });

  it("has a click sound for each press, except in the silent kit", () => {
    expect(sfxCues([], "professional", [4, 4.6]).map((c) => c.kind)).toEqual(["click", "click"]);
    expect(sfxCues([], "trust", [4])).toEqual([]);
  });
});
