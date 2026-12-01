import { describe, expect, it, vi } from "vitest";
import { evaluateClip, type FaceFrames } from "@/lib/clip-checks/evaluate";
import { faceCheckWithSecondLook, mergeFaceAnswers, needsSecondLook } from "@/lib/clip-checks/second-look";

// The AI face check is asked a second time only when the first answer would fail the clip, and
// a frame counts as a problem only when both answers agree (one flaky "2 faces" must not send a
// good client back; a real problem still fails both times).

const f = (faces: number, clear: boolean) => ({ faces, face_clear: clear });
const good: FaceFrames = Array.from({ length: 6 }, () => f(1, true));

describe("when is a second look needed", () => {
  it("not for a good answer, even with one unclear frame (5 of 6 is enough)", () => {
    expect(needsSecondLook(good)).toBe(false);
    expect(needsSecondLook([...good.slice(0, 5), f(1, false)])).toBe(false);
  });
  it("for any frame without exactly one face, or fewer than 5 clear", () => {
    expect(needsSecondLook([...good.slice(0, 5), f(2, true)])).toBe(true);
    expect(needsSecondLook([...good.slice(0, 5), f(0, false)])).toBe(true);
    expect(needsSecondLook([...good.slice(0, 4), f(1, false), f(1, false)])).toBe(true);
  });
});

describe("merging two answers, frame by frame", () => {
  it("a stray '2 faces' in one answer is overruled by the other", () => {
    const first = [...good.slice(0, 5), f(2, false)];
    expect(mergeFaceAnswers(first, good)).toEqual(good);
  });
  it("a missed face (0) in one answer is overruled by the other", () => {
    expect(mergeFaceAnswers([f(0, false), ...good.slice(1)], good)).toEqual(good);
  });
  it("both answers agree on a real problem: it stays", () => {
    const bad = [f(2, false), ...good.slice(1)];
    expect(mergeFaceAnswers(bad, bad)[0]).toEqual({ faces: 2, face_clear: false });
    const noFace = [f(0, false), ...good.slice(1)];
    expect(mergeFaceAnswers(noFace, noFace)[0]).toEqual({ faces: 0, face_clear: false });
  });
  it("clear means one face AND clear in either answer; never clear with two faces", () => {
    expect(mergeFaceAnswers([f(1, false)], [f(1, true)])).toEqual([f(1, true)]);
    expect(mergeFaceAnswers([f(2, true)], [f(2, true)])).toEqual([f(2, false)]);
  });
});

describe("faceCheckWithSecondLook", () => {
  it("a good first answer: asked once", async () => {
    const ask = vi.fn(async () => ({ frames: good }));
    expect(await faceCheckWithSecondLook(ask)).toEqual({ frames: good, askedTwice: false });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("the case from the test: '2, 2, 2, 1, 1, 1 and 3 of 6 clear', then a good second answer: the clip passes", async () => {
    const flaky: FaceFrames = [f(2, false), f(2, false), f(2, false), f(1, true), f(1, true), f(1, true)];
    const answers = [{ frames: flaky }, { frames: good }];
    const ask = vi.fn(async () => answers.shift()!);
    const result = await faceCheckWithSecondLook(ask);
    expect(result.askedTwice).toBe(true);
    expect(result.frames).toEqual(good);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("a real second person (2 faces both times) still fails the clip; asked only twice, never more", async () => {
    const bad: FaceFrames = [f(2, false), f(2, false), ...good.slice(2)];
    const ask = vi.fn(async () => ({ frames: bad }));
    const result = await faceCheckWithSecondLook(ask);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(result.frames.filter((x) => x.faces > 1)).toHaveLength(2);
    // ...and the checks still say so, in the same words as before.
    const checked = evaluateClip(measuredGood(), result.frames);
    expect(checked.passed).toBe(false);
    expect(checked.checks.find((c) => c.code === "one_face")?.passed).toBe(false);
  });

  it("no face at all (both times) still fails", async () => {
    const none: FaceFrames = Array.from({ length: 6 }, () => f(0, false));
    const result = await faceCheckWithSecondLook(async () => ({ frames: none }));
    expect(result.frames).toEqual(none);
  });

  it("a second call that fails, or returns another number of frames, is ignored: the first answer stands", async () => {
    const bad: FaceFrames = [f(2, false), ...good.slice(1)];
    const calls = [async () => ({ frames: bad }), async () => { throw new Error("Groq down"); }];
    const failing = await faceCheckWithSecondLook(() => calls.shift()!());
    expect(failing).toEqual({ frames: bad, askedTwice: false });
    const short = [async () => ({ frames: bad }), async () => ({ frames: good.slice(0, 3) })];
    expect((await faceCheckWithSecondLook(() => short.shift()!())).frames).toEqual(bad);
  });
});

function measuredGood() {
  return {
    durationS: 60, width: 1920, height: 1080, fps: 30, loudnessLufs: -18, longestSilenceS: 0.5, brightness: 130,
  } as unknown as Parameters<typeof evaluateClip>[0];
}
