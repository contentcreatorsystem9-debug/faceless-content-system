// Soft sounds, name card and timeline card (owner, 3 Dec 2026).
import { describe, expect, it } from "vitest";
import { buildEditArgs, buildLoudnessMeasureArgs } from "@/lib/edit";
import { audioFilterGraph } from "@/lib/music";
import { gainForPercent, musicDuckRatio, parsePercent, percentForGain, previewVolume } from "@/lib/music-levels";
import { applyDirectorRules } from "@/lib/scene-director";
import { buildSfxArgs, sfxCues } from "@/lib/sfx";
import { planScenes, type Beat } from "@/lib/style-kits";

const scenes = [
  { type: "full_face" as const, start_s: 0 },
  { type: "split" as const, start_s: 3 },
  { type: "face_card" as const, start_s: 6 },
  { type: "stat" as const, start_s: 6.4 },
  { type: "full_face" as const, start_s: 9 },
  { type: "end_card" as const, start_s: 12 },
];

describe("sound effects", () => {
  it("whooshes on a new picture and pops on a card, never on top of each other", () => {
    expect(sfxCues(scenes, "energetic")).toEqual([
      { at_s: 3, kind: "whoosh" },
      { at_s: 6, kind: "pop" },
      { at_s: 12, kind: "whoosh" },
    ]);
  });

  it("the calm kit is silent and the professional kit only pops", () => {
    expect(sfxCues(scenes, "trust")).toEqual([]);
    expect(sfxCues(scenes, "professional").map((c) => c.kind)).toEqual(["pop"]);
  });

  it("builds one track of the video's length with each sound at its time", () => {
    const args = buildSfxArgs({ cues: [{ at_s: 3, kind: "pop" }], durationS: 12, output: "/tmp/sfx.wav" });
    expect(args.join(" ")).toContain("anullsrc=r=48000:cl=stereo:d=12");
    expect(args.join(" ")).toContain("adelay=3000:all=1");
    expect(args.at(-1)).toBe("/tmp/sfx.wav");
  });

  it("is mixed over voice and music, left out of the stem checks, and unchanged when there is none", () => {
    const music = { input: 1, durationS: 10 };
    expect(audioFilterGraph({ music, sfx: { input: 3 }, loudness: null })).toContain("[talk][fx]amix");
    expect(audioFilterGraph({ music, loudness: null, stem: "voice" })).not.toContain("[fx]");
    // The final mix with effects is limited, so a sharp click stays under Gate 4's peak after the AAC encode.
    const measured = { input_i: -20, input_tp: -3, input_lra: 5, input_thresh: -30, target_offset: 0 };
    expect(audioFilterGraph({ music, sfx: { input: 3 }, loudness: measured })).toMatch(/linear=true:print_format=summary,alimiter=limit=0\.631:[^,]*level=false,aresample=48000\[aout\]$/);
    expect(audioFilterGraph({ music, loudness: measured })).not.toContain("alimiter");
    expect(audioFilterGraph({ music, sfx: { input: 3 }, loudness: "measure" })).not.toContain("alimiter");
    expect(audioFilterGraph({ loudness: null })).toBe(audioFilterGraph({ sfx: null, loudness: null }));
    const measure = buildLoudnessMeasureArgs({ input: "/tmp/raw.mp4", musicPath: "/tmp/bed.m4a", durationS: 10, sfxPath: "/tmp/sfx.wav" });
    expect(measure).toContain("/tmp/sfx.wav");
    const edit = buildEditArgs({ input: "/tmp/raw.mp4", output: "/tmp/out.mp4", captionsPath: "/tmp/c.ass", fontsDir: "/tmp/fonts", durationS: 10, extras: { sfx: { path: "/tmp/sfx.wav" } } });
    expect(edit).toContain("/tmp/sfx.wav");
  });
});

const beat = (role: Beat["role"], i: number, more: Partial<Beat> = {}): Beat => ({ role, start_s: i * 3, end_s: i * 3 + 3, text: "A tip", ...more });

describe("name card and timeline card", () => {
  const beats = [
    beat("hook", 0),
    beat("story", 1, { names: ["Brian Chesky", "Joe Gebbia"] }),
    beat("story", 2),
    beat("story", 3, { names: ["Brian Chesky"] }),
    beat("story", 4, { timeline: ["2007", "Conference", "3 guests"] }),
    beat("cta", 5),
  ];

  it("appear once each, over the face, with their lists", () => {
    const planned = planScenes(beats, "energetic");
    const names = planned.filter((s) => s.card === "names");
    const timeline = planned.filter((s) => s.card === "timeline");
    expect(names).toHaveLength(1);
    expect(names[0]).toMatchObject({ type: "side_card", items: ["Brian Chesky", "Joe Gebbia"] });
    expect(timeline).toHaveLength(1);
    expect(timeline[0]!.items).toEqual(["2007", "Conference", "3 guests"]);
  });

  it("only ever show words the script says", () => {
    const script = "Stop now. Brian Chesky ne 2007 mein conference dekhi. Follow karein.";
    const { beats: out } = applyDirectorRules(
      [
        { role: "hook", at_words: "Stop now", text: "", broll: "" },
        { role: "story", at_words: "Brian Chesky ne", text: "", broll: "", names: ["Brian Chesky", "Elon Musk", "Brian"], timeline: ["2007", "conference", "bought Twitter"] },
        { role: "cta", at_words: "Follow karein", text: "", broll: "" },
      ],
      script,
    );
    expect(out[1]).toMatchObject({ names: ["Brian Chesky"], timeline: ["2007", "conference"] });
  });
});

describe("music volume", () => {
  it("turns the slider's percent into the mix level and back", () => {
    expect([5, 50, 75, 100].map(gainForPercent)).toEqual([-30.4, -16, -8, 0]);
    expect(percentForGain(-16)).toBe(50);
    expect(percentForGain(-40)).toBe(5);
    expect([-30, -16, -8, 0].map(musicDuckRatio)).toEqual([8, 8, 4.75, 1.5]);
    expect(previewVolume(50)).toBeCloseTo(0.06, 2);
    expect(previewVolume(100)).toBeCloseTo(0.58, 2);
    expect([parsePercent("60"), parsePercent(""), parsePercent("500"), parsePercent("6.5")]).toEqual([60, undefined, undefined, undefined]);
  });

  it("uses the chosen level in the mix, else the usual one", () => {
    const music = { input: 1, durationS: 10 };
    const loud = audioFilterGraph({ music: { ...music, gain_db: gainForPercent(100) }, loudness: null });
    expect(loud).toContain("volume=0dB[bed]");
    expect(loud).toContain("ratio=1.5:");
    expect(audioFilterGraph({ music, loudness: null })).toContain("volume=-16dB[bed]");
  });
});
