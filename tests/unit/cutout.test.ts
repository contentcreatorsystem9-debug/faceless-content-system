import { describe, expect, it } from "vitest";
import { cleanMask, createMaskTimeline, erodeMask, medianMask, mixMasks, modelInput } from "@/lib/cutout";

const W = 40;
const H = 60;
/** A mask with filled rectangles (x0, y0, x1, y1 inclusive). */
function mask(...boxes: [number, number, number, number, number?][]): Uint8Array {
  const m = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1, v = 255] of boxes) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y * W + x] = v;
  return m;
}
const at = (m: Uint8Array, x: number, y: number) => m[y * W + x]!;

describe("cleanMask", () => {
  it("keeps only the speaker's shape: a stray speck (a lamp, a chair edge) goes", () => {
    const clean = cleanMask(mask([10, 10, 30, 59], [0, 0, 3, 3]), W, H);
    expect(at(clean, 20, 30)).toBe(255);
    expect(at(clean, 1, 1)).toBe(0);
  });

  it("fills holes inside the body (a white shirt MODNet half-missed) and makes the inside solid", () => {
    const raw = mask([10, 10, 30, 59], [18, 25, 22, 35, 0], [24, 40, 26, 42, 90]);
    const clean = cleanMask(raw, W, H);
    expect(at(clean, 20, 30)).toBe(255);
    expect(at(clean, 25, 41)).toBe(255);
  });

  it("keeps the soft edge and returns an empty mask when nothing was found", () => {
    const raw = mask([10, 10, 30, 59], [9, 10, 9, 59, 100]);
    const clean = cleanMask(raw, W, H);
    expect(at(clean, 9, 30)).toBe(100); // the soft fringe next to the shape
    expect(at(clean, 5, 30)).toBe(0);
    expect(cleanMask(new Uint8Array(W * H), W, H).every((v) => v === 0)).toBe(true);
  });
});

describe("mask smoothing", () => {
  it("the median of five matches a plain sort on random values", () => {
    const masks = Array.from({ length: 5 }, () => Uint8Array.from({ length: 5000 }, () => Math.floor(Math.random() * 256)));
    const fast = medianMask(masks);
    for (let i = 0; i < 5000; i++) {
      const sorted = masks.map((m) => m[i]!).sort((a, b) => a - b);
      expect(fast[i]).toBe(sorted[2]);
    }
    expect(medianMask(masks.slice(0, 3))[0]).toBe([0, 1, 2].map((k) => masks[k]![0]!).sort((a, b) => a - b)[1]);
  });

  it("a one-frame flash in the middle of five is gone after the median", () => {
    const body = mask([10, 10, 30, 59]);
    const flash = mask([10, 10, 30, 59], [0, 0, 9, 9]);
    expect(at(medianMask([body, body, flash, body, body]), 5, 5)).toBe(0);
  });

  it("erode pulls the edge in by one pixel; mix goes from one mask to the next", () => {
    const eroded = erodeMask(mask([10, 10, 30, 59]), W, H);
    expect(at(eroded, 10, 30)).toBe(0);
    expect(at(eroded, 11, 30)).toBe(255);
    expect(at(eroded, 20, 59)).toBe(255); // the bottom edge of the picture is not eaten
    const a = new Uint8Array([0, 100]);
    const b = new Uint8Array([200, 100]);
    expect([...mixMasks(a, b, 0.5)]).toEqual([100, 100]);
    expect(mixMasks(a, b, 0)).toBe(a);
  });

  it("model input is channels first in -1..1", () => {
    const x = modelInput(new Uint8Array([0, 255, 127.5, 255, 0, 0]), 2, 1);
    expect([...x].map((v) => Math.round(v * 100) / 100 + 0)).toEqual([-1, 1, 1, -1, 0, -1]);
  });
});

describe("createMaskTimeline", () => {
  /** A mask whose every pixel is `v` (so the emitted values show which sample a frame came from). */
  const flat = (v: number) => new Uint8Array(4).fill(v);

  it("gives exactly one mask per video frame, mixing between samples and holding after the last", async () => {
    const got: number[] = [];
    const timeline = createMaskTimeline({ frames: 9, every: 2, window: 1, w: 2, h: 2, emit: async (m) => void got.push(m[0]!) });
    for (const v of [0, 100, 200, 250, 250]) await timeline.push(flat(v));
    expect(await timeline.end()).toBe(9);
    // erode keeps flat masks flat; frame 1 mixes samples 0 and 1, the last frame holds sample 4.
    expect(got).toEqual([0, 50, 100, 150, 200, 225, 250, 250, 250]);
  });

  it("streams: frames leave as soon as their samples are smoothed (memory stays small)", async () => {
    let emitted = 0;
    const timeline = createMaskTimeline({ frames: 40, every: 2, window: 5, w: 2, h: 2, emit: async () => void emitted++ });
    for (let k = 0; k < 10; k++) await timeline.push(flat(k * 10));
    expect(emitted).toBeGreaterThan(10);
    for (let k = 10; k < 20; k++) await timeline.push(flat(k * 10));
    expect(await timeline.end()).toBe(40);
  });

  it("a video with fewer samples than the smoothing window still works, and no samples is an error", async () => {
    const got: number[] = [];
    const timeline = createMaskTimeline({ frames: 3, every: 2, window: 5, w: 2, h: 2, emit: async (m) => void got.push(m[0]!) });
    await timeline.push(flat(10));
    await timeline.push(flat(30));
    expect(await timeline.end()).toBe(3);
    expect(got).toHaveLength(3);
    await expect(createMaskTimeline({ frames: 3, every: 1, window: 5, w: 2, h: 2, emit: async () => undefined }).end()).rejects.toThrow();
  });
});
