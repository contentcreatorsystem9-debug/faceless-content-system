import { describe, expect, it } from "vitest";
import {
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
  it("has 9 templates, each with its own id and three different split shapes", () => {
    expect(TEMPLATE_IDS).toHaveLength(9);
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
