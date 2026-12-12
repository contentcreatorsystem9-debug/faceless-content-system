import { describe, expect, it } from "vitest";
import { CLIP_CHECKS } from "@/lib/qa/config";
import { cameraProblem, CONSENT_UPLOAD, promptAt, RECORDING, recordingPhase, recordingPrompts } from "@/lib/consent-upload-rules";

// Recording in the browser (components/admin/consent-upload.tsx): timing, on-screen prompts and
// the camera sharpness check, on laptops and phones.

describe("recording length", () => {
  it("fits the 50 MB upload cap even at the longest, and passes the clip checks' minimum", () => {
    const bytesAtMax = ((RECORDING.video_bits + RECORDING.audio_bits) / 8) * RECORDING.max_s;
    expect(bytesAtMax).toBeLessThan(CONSENT_UPLOAD.max_bytes * 0.9);
    expect(RECORDING.stop_bytes).toBeLessThan(CONSENT_UPLOAD.max_bytes);
    expect(RECORDING.min_s).toBeGreaterThanOrEqual(CLIP_CHECKS.min_duration_s);
    expect(RECORDING.max_s).toBeLessThanOrEqual(CLIP_CHECKS.max_duration_s);
    expect(RECORDING.min_short_side_px).toBe(CLIP_CHECKS.min_short_side_px);
  });

  it("phases: keep going → ok → good → ending", () => {
    expect(recordingPhase(5)).toBe("too_short");
    expect(recordingPhase(RECORDING.min_s)).toBe("ok");
    expect(recordingPhase(RECORDING.good_s)).toBe("good");
    expect(recordingPhase(RECORDING.max_s - 5)).toBe("ending");
  });
});

describe("what to say on screen", () => {
  const prompts = recordingPrompts();

  it("no consent words (12 Dec 2026): starts with an introduction, then moves on in order over 2 minutes", () => {
    expect(promptAt(0, prompts).title).toBe("Introduce yourself");
    expect(prompts.some((p) => /3 words|your words/i.test(`${p.title} ${p.say}`))).toBe(false);
    expect(promptAt(RECORDING.max_s, prompts).title).toBe("Close");
    const starts = prompts.map((p) => p.from);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts.every((s) => s < RECORDING.max_s)).toBe(true);
  });
});

describe("camera sharpness", () => {
  it("1080p and 720p pass (720p with a 1080p-is-better note on the page); below 720p is refused with a way out", () => {
    expect(cameraProblem(1920, 1080)).toBeNull();
    expect(cameraProblem(1080, 1920)).toBeNull();
    expect(cameraProblem(1280, 720)).toBeNull();
    expect(cameraProblem(960, 540)).toMatch(/540p.*phone/);
    expect(cameraProblem(640, 480)).toMatch(/480p.*phone/);
    expect(cameraProblem(0, 0)).toBeNull();
    // On a phone the way out is Chrome or the camera app + upload (not "use your phone").
    expect(cameraProblem(576, 1024, true)).toMatch(/576p.*Upload a file instead/);
  });
});
