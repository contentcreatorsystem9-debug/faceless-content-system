import { describe, expect, it } from "vitest";
import { EMPTY_FLAT_BLACK, emptyStretch, flatShare, mainSpeaker, speakerParts, speakerStill, type SpeakerTrack, type TrackFace } from "@/lib/speaker-track";
import { layoutStudio, type StudioLayoutPart } from "@/lib/studio-layout";
import { applyStudioRules, studioInputsOf } from "@/lib/studio-director";

// The live upload of 17 Dec 2026 that came out badly: an already-edited video (number screen, map,
// split screens with the speaker in the bottom half, a corner circle, the end card). Its six-frame
// face guess landed at y=1326, and every part was drawn as if the speaker filled the frame.
const SPEAKER = { x: 300, y: 720, size: 350 };
const CIRCLE = { x: 800, y: 470, size: 170 };
const SPLIT = { x: 540, y: 1400, size: 330 };
const STOCK_PERSON = { x: 700, y: 400, size: 260 };

function track(seconds: [number, TrackFace][]): SpeakerTrack {
  const faces: TrackFace[] = [];
  for (const [s, face] of seconds) for (let i = 0; i < s * 2; i++) faces.push(face ? { ...face, x: face.x + (i % 3) * 6, y: face.y + (i % 2) * 8 } : null);
  return { step_s: 0.5, faces };
}

// 0-6 speaker, 6-10 number screen, 10-14 circle, 14-20 speaker, 20-24 split, 24-28 stock clip, 28-32 speaker.
const EDITED = track([
  [6, SPEAKER],
  [4, null],
  [4, CIRCLE],
  [6, SPEAKER],
  [4, SPLIT],
  [4, STOCK_PERSON],
  [4, SPEAKER],
]);
const PARTS = [
  [0, 6],
  [6, 10],
  [10, 14],
  [14, 20],
  [20, 24],
  [24, 28],
  [28, 32],
].map(([start_s, end_s]) => ({ start_s: start_s!, end_s: end_s! }));

describe("the speaker, part by part", () => {
  it("finds the real speaker in an already-edited video (not the circle, the split or a stock face)", () => {
    const main = mainSpeaker(EDITED)!;
    expect(Math.abs(main.x - SPEAKER.x)).toBeLessThan(20);
    expect(Math.abs(main.y - SPEAKER.y)).toBeLessThan(20);
    expect(Math.abs(main.size - SPEAKER.size)).toBeLessThan(10);
  });

  it("shows the speaker only where the speaker really is", () => {
    const parts = speakerParts(EDITED, PARTS, null);
    expect(parts.map((p) => (p.present ? "S" : "-")).join("")).toBe("S--S--S");
    for (const p of parts.filter((x) => x.present)) expect(Math.abs(p.face!.y - SPEAKER.y)).toBeLessThan(30);
  });

  it("a plain talking video is the speaker everywhere, even when the head moves a little", () => {
    const moving: SpeakerTrack = { step_s: 0.5, faces: Array.from({ length: 64 }, (_, i) => ({ x: 540 + Math.sin(i) * 90, y: 800 + Math.cos(i / 3) * 120, size: 360 + (i % 5) * 10 })) };
    expect(speakerParts(moving, PARTS, null).every((p) => p.present)).toBe(true);
  });

  it("a few missed looks do not take the speaker away; no face at all takes it away everywhere", () => {
    const blinky = track([[32, SPEAKER]]);
    for (let i = 0; i < blinky.faces.length; i += 4) blinky.faces[i] = null;
    expect(speakerParts(blinky, PARTS, null).every((p) => p.present)).toBe(true);
    expect(speakerParts(track([[32, null]]), PARTS, null).every((p) => !p.present)).toBe(true);
  });

  it("not measured = every part as before (nothing is taken away when nothing is known)", () => {
    expect(speakerParts(null, PARTS, SPEAKER)).toEqual(PARTS.map(() => ({ present: true, face: SPEAKER })));
  });

  it("the end card's still is taken where the speaker is", () => {
    expect(speakerStill(EDITED, 8)).toBeLessThan(6);
    expect(speakerStill(EDITED, 2)).toBe(2);
    expect(speakerStill(null, 8)).toBe(8);
  });
});

describe("parts without the speaker play the upload as it is", () => {
  it("draws nothing on them, hides the captions there, and keeps the speaker parts as before", () => {
    const words = PARTS.flatMap((p) => [0, 1, 2].map((k) => ({ text: `w${p.start_s}-${k}`, start_s: p.start_s + 0.3 + k, end_s: p.start_s + 0.8 + k })));
    const plan = PARTS.map((p, i) => ({ n: i + 1, role: (i === 0 ? "hook" : i === PARTS.length - 1 ? "cta" : "point") as StudioLayoutPart["role"], start_s: p.start_s, end_s: p.end_s, line: "", media: null }));
    const direction = applyStudioRules(studioInputsOf(plan as never, Object.fromEntries(plan.map((p) => [p.n, 0]))), null);
    const speakers = speakerParts(EDITED, PARTS, null);
    const parts: StudioLayoutPart[] = plan.map((p, i) => ({ ...p, words: words.filter((w) => w.start_s >= p.start_s && w.start_s < p.end_s), choice: direction.parts[i]!, media: [], speaker: speakers[i]! }));
    const layout = layoutStudio({ parts, face: mainSpeaker(EDITED), cutout: true, followText: "follow", seed: "x" });
    expect(layout.as_is).toEqual([
      [6, 10],
      [10, 14],
      [20, 24],
      [24, 28],
    ]);
    for (const [a, b] of layout.as_is!) {
      expect(layout.beats.find((x) => x.start === a)!.els).toEqual([]);
      expect(layout.quiet.some(([q0, q1]) => q0 <= a && q1 >= b)).toBe(true);
      expect(layout.zooms.some((z) => z.start < b && z.end > a)).toBe(false);
    }
    // The speaker parts still have their blocks.
    expect(layout.beats.find((x) => x.start === 0)!.els.length).toBeGreaterThan(0);
  });
});

describe("the safety net: the drawn picture is never emptier than the upload", () => {
  const flat = (r: number, g: number, b: number) => {
    const f = new Uint8Array(54 * 96 * 3);
    for (let i = 0; i < f.length; i += 3) [f[i], f[i + 1], f[i + 2]] = [r, g, b];
    return f;
  };
  const busy = (seed: number) => {
    const f = new Uint8Array(54 * 96 * 3);
    for (let i = 0; i < f.length; i++) f[i] = (i * 37 + seed * 101) % 251;
    return f;
  };
  const speakerOnBlack = () => {
    const f = flat(2, 2, 2);
    for (let y = 30; y < 96; y++) for (let x = 12; x < 42; x++) f.set([220, 200, 190], (y * 54 + x) * 3);
    return f;
  };

  it("a flat frame is flat; a cut-out speaker on black is not; a picture is not", () => {
    expect(flatShare(flat(0, 0, 0))).toBe(1);
    expect(flatShare(speakerOnBlack())).toBeLessThan(0.9);
    expect(flatShare(busy(1))).toBeLessThan(0.5);
  });

  it("finds the stretch where the drawing went black while the upload had a picture", () => {
    const upload = Array.from({ length: 20 }, (_, i) => busy(i));
    const drawn = upload.map((_, i) => (i >= 6 && i < 11 ? flat(1, 1, 1) : speakerOnBlack()));
    expect(emptyStretch(drawn, upload, 0.5, 10)).toEqual({ start_s: 3, length_s: 2.5 });
  });

  it("an upload that is itself black there is not a failure, and the end card is not checked", () => {
    const upload = Array.from({ length: 20 }, (_, i) => (i >= 6 && i < 11 ? flat(0, 0, 0) : busy(i)));
    const drawn = upload.map((_, i) => (i >= 6 && i < 11 ? flat(0, 0, 0) : speakerOnBlack()));
    expect(emptyStretch(drawn, upload, 0.5, 10).length_s).toBe(0);
    const late = Array.from({ length: 20 }, (_, i) => (i >= 16 ? flat(0, 0, 0) : speakerOnBlack()));
    expect(emptyStretch(late, Array.from({ length: 20 }, (_, i) => busy(i)), 0.5, 8).length_s).toBe(0);
  });

  it("Black Studio: a far speaker in a dark suit on the black background is a picture, a black screen is still a failure", () => {
    const upload = Array.from({ length: 20 }, (_, i) => busy(i));
    // 93% of the frame is black, the rest the face and a shirt.
    const darkSuit = Uint8Array.from({ length: 5400 * 3 }, (_, i) => (i < 5400 * 3 * 0.07 ? 90 + ((i * 53) % 160) : 8));
    expect(emptyStretch(upload.map(() => darkSuit), upload, 0.5, 10).length_s).toBeGreaterThan(1.5);
    expect(emptyStretch(upload.map(() => darkSuit), upload, 0.5, 10, EMPTY_FLAT_BLACK).length_s).toBe(0);
    expect(emptyStretch(upload.map((_, i) => (i >= 6 && i < 11 ? flat(8, 8, 10) : darkSuit)), upload, 0.5, 10, EMPTY_FLAT_BLACK).length_s).toBe(2.5);
  });
});
