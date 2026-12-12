import { describe, expect, it } from "vitest";
import { loadRecordingGuide, parseGuide } from "@/lib/recording-guide";

describe("recording guide", () => {
  it("turns the Markdown into sections of plain lines (no ** or list markers)", () => {
    const md = "# Title\n\nIntro line.\n\n## Camera\n\n- Use the **back camera**.\n1. Say the words.\n- [ ] Self check\n";
    expect(parseGuide(md)).toEqual([
      { heading: "Title", lines: ["Intro line."] },
      { heading: "Camera", lines: ["Use the back camera.", "Say the words.", "Self check"] },
    ]);
  });

  it("loads docs/RECORDING-GUIDE.md: 2 minutes, phone camera, glasses fine, no consent words", () => {
    const sections = loadRecordingGuide();
    expect(sections.map((s) => s.heading)).toEqual(
      expect.arrayContaining(["How to record your clip", "What to record", "Which camera", "Light", "How to talk"]),
    );
    const all = sections.flatMap((s) => s.lines).join("\n");
    expect(all).toContain("About 2 minutes of you talking");
    expect(all).toContain("Glasses and caps are fine");
    expect(all).toContain("no sunglasses");
    expect(all).toContain("Avoid recording on a laptop");
    expect(all).not.toMatch(/3 words|three words/i);
    expect(all).not.toContain("**");
  });
});
