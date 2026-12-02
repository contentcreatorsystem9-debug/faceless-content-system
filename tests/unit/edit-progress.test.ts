// Percent progress (owner, 2 Dec 2026): few writes, never backwards, honest time left.
import { describe, expect, it } from "vitest";
import { createProgressReporter, leftInWords, overallPercent, secondsLeft, type EditProgress } from "@/lib/edit-progress";
import { videoProgress, withPercent } from "@/lib/progress";

describe("the progress reporter", () => {
  it("writes on a new step or every few seconds, never backwards, and ignores a failed write", async () => {
    let clock = 0;
    const writes: EditProgress[] = [];
    const report = createProgressReporter(async (p) => {
      writes.push(p);
      if (p.stage === "ffmpeg") throw new Error("storage down");
    }, () => clock);
    report(1, "download");
    report(30, "drawing");
    report(31, "drawing"); // too soon
    clock = 4_000;
    report(45, "drawing");
    report(20, "ffmpeg"); // a new step, but never backwards
    report(100, "done");
    expect(writes.map((w) => [w.percent, w.stage])).toEqual([[1, "download"], [30, "drawing"], [45, "drawing"], [45, "ffmpeg"], [100, "done"]]);
  });

  it("says how long is left only when it can judge", () => {
    const at = (percent: number, seconds: number) => ({ percent, stage: "drawing", started_at: new Date(0).toISOString(), updated_at: new Date(seconds * 1000).toISOString() });
    expect(secondsLeft(at(5, 100))).toBeNull();
    expect(secondsLeft(at(50, 180))).toBe(180);
    expect(leftInWords(180)).toBe("about 3 min left");
    expect(leftInWords(20)).toBe("less than a minute left");
    expect(leftInWords(null)).toBe("");
  });

  it("shows the whole job's percent on a running video only", () => {
    expect(overallPercent("editing", { percent: 40, stage: "drawing", started_at: "", updated_at: "" })).toBe(45);
    const running = withPercent(videoProgress("editing", "admin"), "editing", { percent: 40, stage: "drawing", started_at: new Date(0).toISOString(), updated_at: new Date(120_000).toISOString() });
    expect(running).toMatchObject({ percent: 45 });
    expect(running!.headline).toContain("45% · about 3 min left");
    const done = videoProgress("ready", "admin");
    expect(withPercent(done, "ready", null)).toEqual(done);
  });
});
