import { describe, expect, it } from "vitest";
import { scriptOutput } from "@/lib/ai-schemas";
import { runClaudeTask } from "@/lib/claude";
import { SCENES } from "@/lib/qa/config";
import { timeBeats, type ScriptBeat } from "@/lib/scene-timing";

const TEXT = "Had a car accident? Do these three things. First call the police. Take clear photos. Follow for more tips.";
const words = TEXT.split(" ").map((text, i) => ({ text, start_s: i * 0.4, end_s: i * 0.4 + 0.35 }));
const DURATION = words.length * 0.4 + 0.3;
const beat = (role: ScriptBeat["role"], at_words: string, text = "", broll = ""): ScriptBeat => ({ role, at_words, text, broll });

describe("timeBeats: script parts → timed beats", () => {
  it("each beat starts when its first words are said; the first at 0, the last ends with the video", () => {
    const timed = timeBeats(
      [beat("hook", "Had a car"), beat("point", "First call the", "Call the police"), beat("example", "Take clear photos", "", "car crash"), beat("cta", "Follow for more")],
      words,
      DURATION,
    )!;
    expect(timed.map((b) => b.role)).toEqual(["hook", "point", "example", "cta"]);
    expect(timed[0].start_s).toBe(0);
    expect(timed[1].start_s).toBeCloseTo(words.findIndex((w) => w.text === "First") * 0.4);
    expect(timed.at(-1)!.end_s).toBeCloseTo(DURATION);
    for (let i = 1; i < timed.length; i++) expect(timed[i].start_s).toBe(timed[i - 1].end_s);
    expect(timed[1]).toMatchObject({ text: "Call the police" });
    expect(timed[2]).toMatchObject({ broll: "car crash" });
    expect(timed[0]).not.toHaveProperty("text");
  });

  it("matching ignores case and punctuation; a beat whose words are missing is dropped", () => {
    const timed = timeBeats([beat("hook", "had a CAR"), beat("point", "words never said"), beat("cta", "follow for more")], words, DURATION)!;
    expect(timed.map((b) => b.role)).toEqual(["hook", "cta"]);
  });

  it("searches forward: a repeated phrase is matched after the previous beat", () => {
    const text = "Do this now. Then do this now again.".split(" ").map((t, i) => ({ text: t, start_s: i, end_s: i + 0.9 }));
    const timed = timeBeats([beat("hook", "Do this now"), beat("point", "do this now", "Again")], text, 9)!;
    expect(timed[1].start_s).toBe(4);
  });

  it(`a beat shorter than ${SCENES.min_scene_s} s joins the one before it`, () => {
    const timed = timeBeats([beat("hook", "Had a car"), beat("point", "Do these three", "x"), beat("point", "three things.", "y"), beat("cta", "Follow for more")], words, DURATION)!;
    // "Do these three" starts 0.4 s before "three things." → dropped.
    expect(timed.map((b) => b.text ?? b.role)).toEqual(["hook", "y", "cta"]);
  });

  it("no beats, one beat, or nothing found → null (plain edit)", () => {
    expect(timeBeats([], words, DURATION)).toBeNull();
    expect(timeBeats([beat("hook", "Had a car")], words, DURATION)).toBeNull();
    expect(timeBeats([beat("hook", "nope"), beat("cta", "nope again")], words, DURATION)).toBeNull();
  });
});

describe("script beats in the script format", () => {
  it("an older edit_plan without beats parses as no beats", () => {
    const old = scriptOutput.shape.edit_plan.parse({ broll_moments: [], emphasis_words: [] });
    expect(old.beats).toEqual([]);
  });

  it("the mock script writer tags beats whose first words are in display_text, hook first and cta last", async () => {
    const brand = {
      id: null, name: "Test Law", niche: "lawyer", audience: null, offers: "Free first call", tone: null, sound_answers: {}, samples: null,
      banned_words: [], language: "en", profile_md: null, pillars: null, words_per_second: 2.5,
    };
    const out = await runClaudeTask("script", {
      brand,
      input: { title: "After an accident", hook: "Had a car accident?", pillar: "Know your rights", format: "talking", max_seconds: 45, words_per_second: 2.5 },
    });
    expect(out.edit_plan.beats[0].role).toBe("hook");
    expect(out.edit_plan.beats.at(-1)!.role).toBe("cta");
    for (const b of out.edit_plan.beats) expect(out.display_text).toContain(b.at_words);
  });
});
