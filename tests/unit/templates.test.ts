import { describe, expect, it } from "vitest";
import { faceFitFrom, videoSizeFromLog } from "@/lib/face-find";
import {
  clipBox,
  FACE_REF,
  HEAD,
  headTransform,
  planTemplateScenes,
  SPLIT_GEOMETRY,
  SPLIT_SHAPES,
  stillMomentS,
  TEMPLATE_H,
  TEMPLATE_IDS,
  TEMPLATE_W,
  VIDEO_TEMPLATES,
  type TemplatePart,
} from "@/lib/templates";

/** The bounding box of a region's outline (polygon / inset / circle / none). */
function bbox(clip: string): { x0: number; y0: number; x1: number; y1: number } {
  if (clip === "none") return { x0: 0, y0: 0, x1: TEMPLATE_W, y1: TEMPLATE_H };
  const nums = [...clip.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));
  if (clip.startsWith("polygon")) {
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  if (clip.startsWith("inset")) {
    const [top, right, bottom, left] = nums as [number, number, number, number];
    return { x0: left, y0: top, x1: TEMPLATE_W - right, y1: TEMPLATE_H - bottom };
  }
  const [r, cx, cy] = nums as [number, number, number];
  return { x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r };
}

const PARTS: TemplatePart[] = [
  { role: "hook", start_s: 0, end_s: 2 },
  { role: "point", start_s: 2, end_s: 5, broll: { wide: "a-wide", tall: "a-tall", extra: "a-extra" } },
  { role: "point", start_s: 5, end_s: 8, broll: { wide: "b-wide", tall: "b-tall" } },
  { role: "cta", start_s: 8, end_s: 12, broll: { wide: "x" } },
  { role: "point", start_s: 12, end_s: 15, broll: { wide: "c-wide" } },
  { role: "point", start_s: 15, end_s: 17 },
];

describe("video templates", () => {
  it("has 10 templates, each with its own id and three different split shapes", () => {
    expect(TEMPLATE_IDS).toHaveLength(11);
    for (const id of TEMPLATE_IDS) {
      const tpl = VIDEO_TEMPLATES[id];
      expect(tpl.id).toBe(id);
      expect(new Set(tpl.splits).size).toBe(3);
    }
  });

  it("never offers the half-half side-by-side split (owner, 6 Dec 2026)", () => {
    expect(SPLIT_SHAPES as readonly string[]).not.toContain("side_by_side");
  });

  it("uses every split shape somewhere", () => {
    const used = new Set(TEMPLATE_IDS.flatMap((id) => VIDEO_TEMPLATES[id].splits));
    expect([...used].sort()).toEqual([...SPLIT_SHAPES].sort());
  });

  it("keeps the speaker's picture over the whole face region of every shape", () => {
    for (const shape of SPLIT_SHAPES) {
      const face = SPLIT_GEOMETRY[shape].regions.find((r) => r.show === "face");
      expect(face, shape).toBeDefined();
      if (face?.show !== "face") continue;
      const t = headTransform(face.head);
      const box = bbox(face.clip);
      expect(t.left, shape).toBeLessThanOrEqual(box.x0);
      expect(t.top, shape).toBeLessThanOrEqual(box.y0);
      expect(t.left + TEMPLATE_W * t.scale, shape).toBeGreaterThanOrEqual(box.x1);
      expect(t.top + TEMPLATE_H * t.scale, shape).toBeGreaterThanOrEqual(box.y1);
    }
  });

  it("puts each picture region's clip box inside the screen", () => {
    for (const shape of SPLIT_SHAPES) {
      for (const region of SPLIT_GEOMETRY[shape].regions) {
        if (region.show === "face") continue;
        expect(region.box.x, shape).toBeGreaterThanOrEqual(0);
        expect(region.box.y, shape).toBeGreaterThanOrEqual(0);
        expect(region.box.x + region.box.w, shape).toBeLessThanOrEqual(TEMPLATE_W);
        expect(region.box.y + region.box.h, shape).toBeLessThanOrEqual(TEMPLATE_H);
      }
    }
  });

  it("plans face scenes for the hook, the ask and parts with no clip; splits take turns", () => {
    for (const id of TEMPLATE_IDS) {
      const tpl = VIDEO_TEMPLATES[id];
      const scenes = planTemplateScenes(tpl, PARTS);
      expect(scenes.map((s) => s.kind)).toEqual(["face", "split", "split", "face", "split", "face"]);
      const shapes = scenes.flatMap((s) => (s.shape ? [s.shape] : []));
      expect(shapes).toEqual([...tpl.splits]);
      for (let i = 1; i < shapes.length; i++) expect(shapes[i]).not.toBe(shapes[i - 1]);
    }
  });

  it("chooses a tall clip for full-screen shapes and a wide one for bands", () => {
    const scenes = planTemplateScenes(VIDEO_TEMPLATES.neon_documentary, PARTS);
    // diagonal (wide), corner_circle (tall), slant (wide)
    expect(scenes[1]).toMatchObject({ shape: "diagonal", broll: "a-wide", broll2: "a-extra" });
    expect(scenes[2]).toMatchObject({ shape: "corner_circle", broll: "b-tall" });
    expect(scenes[4]).toMatchObject({ shape: "slant", broll: "c-wide", broll2: "c-wide" });
  });

  it("never shows the same shape twice running when a template's list wraps", () => {
    const parts: TemplatePart[] = Array.from({ length: 7 }, (_, i) => ({ role: "point", start_s: i, end_s: i + 1, broll: { wide: `w${i}` } }));
    for (const id of TEMPLATE_IDS) {
      const shapes = planTemplateScenes(VIDEO_TEMPLATES[id], parts).map((s) => s.shape);
      for (let i = 1; i < shapes.length; i++) expect(shapes[i]).not.toBe(shapes[i - 1]);
    }
  });
});

describe("the end card's still picture (11 Dec 2026: the speaker must not be talking)", () => {
  it("the first frame when the voice starts silent (the speaker is still at rest there)", () => {
    expect(stillMomentS([{ start_s: 0, end_s: 0.92 }, { start_s: 7.97, end_s: 8.3 }], 12)).toBe(0);
  });

  it("else early in the longest pause (the mouth has just closed); a too short pause does not count", () => {
    expect(stillMomentS([{ start_s: 3, end_s: 3.3 }, { start_s: 7, end_s: 8 }, { start_s: 9, end_s: 9.1 }], 12)).toBe(7.4);
    expect(stillMomentS([{ start_s: 0.02, end_s: 0.08 }, { start_s: 5, end_s: 5.2 }], 12)).toBe(0);
  });

  it("no pause at all, or one running past the end: still a frame inside the video", () => {
    expect(stillMomentS([], 12)).toBe(0);
    expect(stillMomentS([{ start_s: 11.5, end_s: 20 }], 12)).toBeLessThan(12);
  });
});

describe("the face where it really is (11 Dec 2026: the circle must show the whole face)", () => {
  const circle = SPLIT_GEOMETRY.corner_circle.regions.find((r) => r.show === "face")!.head;
  const half = { x: 540, y: 1150, scale: 1 };
  /** Where a point of the face picture lands on screen. */
  const onScreen = (t: { left: number; top: number; scale: number }, p: { x: number; y: number }) => ({ x: t.left + p.x * t.scale, y: t.top + p.y * t.scale });

  it("changes nothing without a measured face, and nothing for a face that sits like Sir's demo", () => {
    expect(headTransform(circle)).toEqual(headTransform(circle, null));
    const plain = headTransform(circle);
    const same = headTransform(circle, { fit: FACE_REF });
    expect(same.scale).toBeCloseTo(plain.scale, 6);
    expect(same.left).toBeCloseTo(plain.left, 6);
    expect(same.top).toBeCloseTo(plain.top, 6);
    expect(HEAD.x).toBe(540);
  });

  it("puts a low, small face in the middle of the circle at the designed size", () => {
    const fit = { x: 400, y: 1300, size: 178 };
    const t = headTransform(circle, { fit });
    // The face's centre lands where the designed head would, at twice the size (178 → 356).
    expect(t.scale).toBeCloseTo(circle.scale * 2, 6);
    const centre = onScreen(t, fit);
    const designed = onScreen(headTransform(circle, { fit: FACE_REF }), FACE_REF);
    expect(centre.x).toBeCloseTo(designed.x, 6);
    expect(centre.y).toBeCloseTo(designed.y, 6);
  });

  it("moves the face by the team's nudge in screen pixels and zooms it", () => {
    const fit = { x: 500, y: 760, size: 356 };
    const before = onScreen(headTransform(circle, { fit }), fit);
    const after = onScreen(headTransform(circle, { fit, adjust: { x: 40, y: -80, zoom: 1 } }), fit);
    expect(after.x - before.x).toBeCloseTo(40, 6);
    expect(after.y - before.y).toBeCloseTo(-80, 6);
    expect(headTransform(circle, { fit, adjust: { x: 0, y: 0, zoom: 1.5 } }).scale).toBeCloseTo(headTransform(circle, { fit }).scale * 1.5, 6);
  });

  it("keeps a screen-size face region covered (never smaller than the screen, no edge showing)", () => {
    for (const fit of [{ x: 100, y: 200, size: 900 }, { x: 1000, y: 1800, size: 100 }, { x: 540, y: 960, size: 356 }]) {
      const t = headTransform(half, { fit, adjust: { x: 400, y: -400, zoom: 0.6 } });
      expect(t.scale).toBeGreaterThanOrEqual(1);
      expect(t.left).toBeLessThanOrEqual(0);
      expect(t.top).toBeLessThanOrEqual(0);
      expect(t.left + TEMPLATE_W * t.scale).toBeGreaterThanOrEqual(TEMPLATE_W - 1e-6);
      expect(t.top + TEMPLATE_H * t.scale).toBeGreaterThanOrEqual(TEMPLATE_H - 1e-6);
    }
  });

  it("a close-up face is made smaller only while the picture still fills the circle", () => {
    const region = SPLIT_GEOMETRY.corner_circle.regions.find((r) => r.show === "face")!;
    const box = clipBox(region.clip);
    const t = headTransform(region.head, { fit: { x: 558, y: 577, size: 629 } }, box);
    expect(TEMPLATE_W * t.scale).toBeGreaterThanOrEqual(box.x1 - box.x0 - 1e-6);
    expect(t.left).toBeLessThanOrEqual(box.x0 + 1e-6);
    expect(t.left + TEMPLATE_W * t.scale).toBeGreaterThanOrEqual(box.x1 - 1e-6);
    expect(t.top).toBeLessThanOrEqual(box.y0 + 1e-6);
    expect(t.top + TEMPLATE_H * t.scale).toBeGreaterThanOrEqual(box.y1 - 1e-6);
    // Still smaller than without the fit (the face fits better), and the measured face is inside the circle.
    expect(t.scale).toBeLessThan(region.head.scale);
  });

  it("a wrong reading cannot blow the picture up or shrink it to nothing", () => {
    expect(headTransform(circle, { fit: { x: 540, y: 720, size: 20 } }).scale).toBeCloseTo(circle.scale * 2.5, 6);
    expect(headTransform(circle, { fit: { x: 540, y: 720, size: 1900 } }).scale).toBeCloseTo(circle.scale * 0.5, 6);
  });

  it("'No circle in this video' uses only the template's other shapes", () => {
    const tpl = VIDEO_TEMPLATES.podcast_clip;
    expect(tpl.splits).toContain("corner_circle");
    const shapes = planTemplateScenes(tpl, PARTS, { noCircle: true }).map((s) => s.shape).filter(Boolean);
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes).not.toContain("corner_circle");
    expect(planTemplateScenes(tpl, PARTS).map((s) => s.shape)).toContain("corner_circle");
  });

  it("reads the face from the frames: the middle value, the biggest sure face, enough frames", () => {
    const box = (x: number, y: number, h: number, score = 0.9) => ({ x, y, width: h, height: h, score });
    // 360x640 frames of a 9:16 video: the face picture is 3x bigger.
    const frames = [[box(100, 200, 100)], [box(110, 210, 110), box(10, 10, 20)], [box(90, 190, 90)], [box(300, 600, 30, 0.3)], []];
    expect(faceFitFrom(frames, { w: 360, h: 640 })).toEqual({ x: 450, y: 750, size: 300 });
    expect(faceFitFrom([[box(100, 200, 100)], [box(100, 200, 100)], []], { w: 360, h: 640 })).toBeNull();
    // A wide video covers the screen by its height, cut at the sides.
    expect(faceFitFrom([[box(300, 100, 60)], [box(300, 100, 60)], [box(300, 100, 60)]], { w: 640, h: 360 })).toEqual({
      x: Math.round((1080 - 640 * (1920 / 360)) / 2 + 330 * (1920 / 360)),
      y: Math.round(130 * (1920 / 360)),
      size: 320,
    });
  });

  it("reads the video's size from ffmpeg's log", () => {
    expect(videoSizeFromLog("  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1080x1920 [SAR 1:1 DAR 9:16], 3000 kb/s, 30 fps")).toEqual({ w: 1080, h: 1920 });
    expect(videoSizeFromLog("  Stream #0:0: Video: h264, yuv420p, 576x1024, 25 fps\n")).toEqual({ w: 576, h: 1024 });
    expect(videoSizeFromLog("  Stream #0:1: Audio: aac, 48000 Hz")).toBeNull();
  });
});
