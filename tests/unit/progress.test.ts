import { describe, expect, it } from "vitest";
import { brollWaitingProgress, changeMessage, consentProgress, consentSnapshot, videoProgress, type ConsentSnapshot } from "@/lib/progress";

// The progress bars, the auto refresh and the "done" pop-up all read these rules.

describe("video progress", () => {
  it("nothing is shown before a video is started", () => {
    for (const status of ["planned", "scripting", "script_review", "needs_you", "approved", "skipped", "whatever"]) {
      expect(videoProgress(status, "client")).toBeNull();
    }
  });

  it("walks the steps while a machine works, waits for the team, and ends done or failed", () => {
    const walk = ["rendering", "audio_qa", "editing", "final_qa", "team_review", "ready"].map((s) => videoProgress(s, "admin")!);
    expect(walk.map((p) => p.current)).toEqual([0, 1, 2, 3, 3, 4]);
    expect(walk.map((p) => p.state)).toEqual(["running", "running", "running", "running", "waiting", "done"]);
    expect(videoProgress("problem", "client")?.state).toBe("failed");
  });

  it("clients read plain words: no gates, engines, renders or QA", () => {
    for (const status of ["queued", "rendering", "rendered", "audio_qa", "editing", "final_qa", "team_review", "ready", "failed", "problem"]) {
      const p = videoProgress(status, "client")!;
      expect(`${p.headline} ${p.steps.join(" ")}`).not.toMatch(/gate|render|engine|qa|heygen|b-roll|error/i);
    }
  });
});

describe("a video waiting in Choose B-roll", () => {
  it("waits for a person: no percent, plain words for the client", () => {
    const admin = brollWaitingProgress("admin");
    expect(admin.state).toBe("waiting");
    expect(admin.percent).toBeUndefined();
    expect(admin.headline).toMatch(/Choose B-roll/);
    expect(brollWaitingProgress("client").headline).not.toMatch(/B-roll|Gate/);
  });
});

describe("consent and twin progress", () => {
  const base: ConsentSnapshot = { hasClip: true, checkStatus: "done", checks: "passed", adminStatus: "pending", avatarStatus: null };

  it("no clip yet: nothing; checking: running; checked: waiting for a person", () => {
    expect(consentProgress({ ...base, hasClip: false, checks: "none", checkStatus: null }, "client")).toBeNull();
    expect(consentProgress({ ...base, checkStatus: "pending", checks: "none" }, "client")).toMatchObject({ state: "running", current: 1 });
    expect(consentProgress({ ...base, checkStatus: "running", checks: "none" }, "admin")).toMatchObject({ state: "running" });
    expect(consentProgress(base, "client")).toMatchObject({ state: "waiting", current: 2 });
    expect(consentProgress({ ...base, checks: "face_only" }, "client")).toMatchObject({ state: "waiting", headline: "Our team is looking at your recording" });
    expect(consentProgress({ ...base, checks: "failed" }, "client")).toMatchObject({ state: "failed" });
    expect(consentProgress({ ...base, checkStatus: "failed", checks: "none" }, "client")).toMatchObject({ state: "failed" });
  });

  it("after approval it follows the twin to ready", () => {
    const at = (avatarStatus: string | null) => consentProgress({ ...base, adminStatus: "approved", avatarStatus }, "client")!;
    expect(at("training").state).toBe("running");
    expect(at("consent_pending")).toMatchObject({ state: "waiting", headline: "Check your email: confirm your consent with HeyGen" });
    expect(at("likeness_test").state).toBe("waiting");
    expect(at("ready")).toMatchObject({ state: "done", current: 4 });
    expect(at("failed").state).toBe("failed");
    expect(at(null).state).toBe("waiting");
    expect(consentProgress({ ...base, adminStatus: "rejected" }, "client")?.state).toBe("failed");
  });

  it("the snapshot only counts checks of the clip that is there now", () => {
    const checks = { passed: true, clip_path: "a.mp4", checks: [] } as never;
    expect(consentSnapshot({ clip_path: "a.mp4", clip_checks: checks, admin_status: "pending" }, null).checks).toBe("passed");
    expect(consentSnapshot({ clip_path: "b.mp4", clip_checks: checks, admin_status: "pending" }, null).checks).toBe("none");
  });
});

describe("the pop-up", () => {
  it("only on a change: done, failed, or a machine handing over to a person", () => {
    expect(changeMessage("running", "running", "x")).toBeNull();
    expect(changeMessage("running", "done", "Your video is ready")).toEqual({ tone: "done", text: "Your video is ready" });
    expect(changeMessage("running", "failed", "x")?.tone).toBe("failed");
    expect(changeMessage("running", "waiting", "x")?.tone).toBe("info");
    expect(changeMessage("waiting", "running", "x")).toBeNull();
  });
});
