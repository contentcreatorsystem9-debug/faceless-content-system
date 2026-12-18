import { describe, expect, it } from "vitest";
import { headFromMask, MASK_H, MASK_W, maskCoverage, masksIn, personMaskArgs, readMasks, type PersonMask } from "@/lib/person-mask";
import { applyStudioRules, type StudioPartInput } from "@/lib/studio-director";
import { bigWordBox, layoutStudio, MAX_HIDDEN_WORD, SHOT, type StudioLayoutPart } from "@/lib/studio-layout";
import { FACE_REF } from "@/lib/templates";

/** A drawn person in frame pixels: a head (x 380-680, y head0-head1) and wide shoulders below it. */
function person(at: number, headTop = 420, shoulders = [120, 960] as const): PersonMask {
  const data = new Uint8Array(MASK_W * MASK_H);
  for (let my = 0; my < MASK_H; my++) {
    for (let mx = 0; mx < MASK_W; mx++) {
      const x = (mx + 0.5) * 10;
      const y = (my + 0.5) * 10;
      const head = x >= 380 && x <= 680 && y >= headTop && y <= headTop + 480;
      const body = x >= shoulders[0] && x <= shoulders[1] && y >= headTop + 480;
      if (head || body) data[my * MASK_W + mx] = 255;
    }
  }
  return { at_s: at, data };
}

describe("the cut-out's real shape (self-check, 18 Dec 2026)", () => {
  it("reads FFmpeg's alpha frames, twice a second, with the VP9 decoder that keeps alpha", () => {
    const args = personMaskArgs({ input: "person.webm", output: "mask.raw" });
    expect(args.slice(args.indexOf("-c:v"), args.indexOf("-c:v") + 2)).toEqual(["-c:v", "libvpx-vp9"]);
    expect(args.join(" ")).toContain("format=yuva420p,alphaextract");
    const raw = new Uint8Array(MASK_W * MASK_H * 3 + 10);
    const masks = readMasks(raw);
    expect(masks.map((m) => m.at_s)).toEqual([0, 0.5, 1]);
    expect(masksIn(masks, 0.4, 0.6).map((m) => m.at_s)).toEqual([0.5]);
    expect(masksIn(masks, 0.7, 0.9).map((m) => m.at_s)).toEqual([1]);
  });

  it("finds the head where the person really is, and measures what it covers", () => {
    const m = person(0);
    const head = headFromMask(m, 1, 356)!;
    expect(Math.abs(head.y0 - 420)).toBeLessThanOrEqual(10);
    expect(Math.abs(head.x0 - 380)).toBeLessThanOrEqual(10);
    expect(Math.abs(head.x1 - 680)).toBeLessThanOrEqual(10);
    expect(maskCoverage({ x0: 400, x1: 660, y0: 500, y1: 600 }, m, 1)).toBeGreaterThan(0.95);
    expect(maskCoverage({ x0: 0, x1: 100, y0: 100, y1: 300 }, m, 1)).toBe(0);
    // Scaled about the bottom middle: a smaller shot leaves the top of the frame empty.
    expect(headFromMask(m, 0.8, 356)!.y0).toBeGreaterThan(head.y0);
    expect(headFromMask({ at_s: 0, data: new Uint8Array(MASK_W * MASK_H) }, 1, 356)).toBeNull();
  });

  it("no big word behind the speaker is hidden more than allowed by the REAL shape, on any script", () => {
    const scripts: StudioPartInput[][] = [
      [
        { n: 1, role: "hook", line: "Sardiyon mein bachon ko bukhar kyun hota hai", clips: 0 },
        { n: 2, role: "point", line: "Raat ko mobile chalana band karein", clips: 0 },
        { n: 3, role: "point", line: "Thanda paani aur kam neend sab se bari wajah hai", clips: 3 },
        { n: 4, role: "cta", line: "Follow karein aur sehat mand rahein", clips: 0 },
      ],
      [
        { n: 1, role: "hook", line: "Paise bachane ka sab se asaan tareeqa", clips: 0 },
        { n: 2, role: "point", line: "Har mahine pehle save karo phir kharch", clips: 2 },
        { n: 3, role: "point", line: "Budget banao aur usse chipak jao", clips: 0 },
        { n: 4, role: "cta", line: "Follow karo", clips: 0 },
      ],
    ];
    for (const script of scripts) {
      const d = applyStudioRules(script, null);
      let t = 0;
      const parts: StudioLayoutPart[] = script.map((p, i) => {
        const words = p.line.split(" ").map((text, k) => ({ text, start_s: t + k * 0.4, end_s: t + k * 0.4 + 0.34 }));
        const part = { n: p.n, role: p.role, start_s: t, end_s: t + words.length * 0.4 + 0.2, words, choice: d.parts[i]!, media: Array.from({ length: p.clips }, (_, k) => `c${p.n}-${k}`) };
        t = part.end_s;
        return part;
      });
      // A tall person whose head starts higher than the face estimate says, with wide shoulders.
      const masks = Array.from({ length: Math.ceil(t * 2) + 1 }, (_, i) => person(i / 2, 330));
      const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "x", masks });
      expect(out.busy.parts_measured).toBeGreaterThan(0);
      out.beats.forEach((beat, i) => {
        const scale = SHOT[parts[i]!.choice.block];
        for (const el of beat.els) {
          if (el.kind !== "big" || !el.behind) continue;
          const box = bigWordBox(el, "archivo");
          const seen = masksIn(masks, beat.start, beat.end);
          expect(Math.max(...seen.map((m) => maskCoverage(box, m, scale)))).toBeLessThanOrEqual(MAX_HIDDEN_WORD + 0.001);
        }
      });
    }
  });
});

describe("Words on screen fixes in the layout (no AI)", () => {
  it("moves, resizes, places and removes a part's big word, with its loop and mouse", async () => {
    const { applyWordFix } = await import("@/lib/studio-layout");
    const head = { x0: 380, x1: 680, y0: 420, y1: 900 };
    const make = () => [
      { kind: "big", at: 1, text: "MOBILE", y: 600, size: 200, tone: "gloss", behind: true },
      { kind: "loop", at: 1.2, x: 540, y: 600, w: 1000, h: 290 },
      { kind: "loop", at: 1.2, x: 540, y: 1500, w: 400, h: 100 },
    ] as never[];
    const above = applyWordFix(make(), { part: 1, place: "above", size: 1, dx: 0, dy: 0, hide: false }, head) as { kind: string; y: number; behind?: boolean; x?: number; size: number }[];
    expect(above[0]!.behind).toBe(false);
    expect(above[0]!.y + 200 * 0.475).toBeLessThanOrEqual(head.y0);
    expect(above[1]!.y).toBe(above[0]!.y); // its loop came along
    expect(above[2]!.y).toBe(1500); // another loop did not
    const chest = applyWordFix(make(), { part: 1, place: "chest", size: 0.8, dx: 40, dy: 0, hide: false }, head) as { y: number; size: number; x?: number }[];
    expect(chest[0]!.size).toBe(160);
    expect(chest[0]!.y - 160 * 0.475).toBeGreaterThanOrEqual(head.y1);
    expect(chest[0]!.x).toBe(580);
    const gone = applyWordFix(make(), { part: 1, place: "auto", size: 1, dx: 0, dy: 0, hide: true }, head) as { kind: string }[];
    expect(gone.map((e) => e.kind)).toEqual(["loop"]);
    // Never off the frame.
    const far = applyWordFix(make(), { part: 1, place: "auto", size: 1, dx: 0, dy: -900, hide: false }, head) as { y: number }[];
    expect(far[0]!.y - 200 * 0.475).toBeGreaterThanOrEqual(0);
  });
});
