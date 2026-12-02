// Owner rules (2 Dec 2026): progress bar where the script speaks of progress; split screens ask for
// wide footage (shown whole); the speaker is never zoomed.
import { describe, expect, it } from "vitest";
import { choosePexelsFile } from "@/lib/broll";
import { KIT_PUNCH_IN, MAX_PROGRESS_CARDS, MAX_SCENE_S, planScenes, progressIn, STYLE_KIT_NAMES, type Beat } from "@/lib/style-kits";

describe("progress lines", () => {
  it("are found in Roman Urdu and English, with a percent only when one is said", () => {
    expect(progressIn("Aap ka business barh raha hai")).toEqual({ percent: null });
    expect(progressIn("Sales mein 40 percent izafa hua")).toEqual({ percent: 40 });
    expect(progressIn("We hit 70% of the goal")).toEqual({ percent: 70 });
    expect(progressIn("Bara design conference tha")).toBeNull();
  });

  it("get a bar card, at most twice, in every kit", () => {
    const beats: Beat[] = Array.from({ length: 9 }, (_, i) => ({
      role: i === 0 ? "hook" : i === 8 ? "cta" : "point",
      start_s: i * 3,
      end_s: i * 3 + 3,
      text: "Sales barh gayi",
      ...(i > 0 && i < 8 ? { progress: { percent: 40 } } : {}),
    }));
    for (const kit of STYLE_KIT_NAMES) {
      const bars = planScenes(beats, kit).filter((s) => s.card === "progress");
      expect(bars.length).toBeGreaterThan(0);
      expect(bars.length).toBeLessThanOrEqual(MAX_PROGRESS_CARDS);
      expect(bars[0]!.percent).toBe(40);
    }
  });
});

describe("no zoom on the speaker; whole footage in a split screen", () => {
  it("no kit zooms the speaker", () => {
    expect(Object.values(KIT_PUNCH_IN).some(Boolean)).toBe(false);
  });

  it("takes a wide Pexels file when wide footage is asked for", () => {
    const files = [
      { link: "https://videos.pexels.com/tall.mp4", file_type: "video/mp4", width: 1080, height: 1920 },
      { link: "https://videos.pexels.com/wide.mp4", file_type: "video/mp4", width: 1920, height: 1080 },
    ];
    expect(choosePexelsFile(files, "landscape")?.link).toContain("wide");
    expect(choosePexelsFile(files)?.link).toContain("tall");
  });
});

describe("a number or clip does not outstay its sentence", () => {
  it("hands a long part back to the speaker", () => {
    const scenes = planScenes(
      [
        { role: "hook", start_s: 0, end_s: 3 },
        { role: "stat", start_s: 3, end_s: 10, text: "3|guests" },
        { role: "cta", start_s: 10, end_s: 12 },
      ],
      "energetic",
    );
    expect(scenes.map((s) => [s.type, s.start_s, s.end_s])).toEqual([
      ["full_face", 0, 3],
      ["stat", 3, 3 + MAX_SCENE_S.stat!],
      ["full_face", 3 + MAX_SCENE_S.stat!, 10],
      ["end_card", 10, 12],
    ]);
  });
});
