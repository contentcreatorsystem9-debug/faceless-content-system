import { describe, expect, it } from "vitest";
import { blackScenes, layoutBlack } from "@/lib/black-layout";
import { CARD_SHOW_LABELS, cardShowsFor } from "@/lib/card-fix";
import { besideSpot, crispFirst, fillsScreen, fullWindow, isPictureStyle, PICTURE_STYLES, speakDuring } from "@/lib/picture-shows";
import { previewCards } from "@/lib/qa-preview";
import { applyStudioRules, type StudioPartInput } from "@/lib/studio-director";
import { bigWordBox, eventTimes, headBox, layoutStudio, touches, type Box, type StudioLayoutPart } from "@/lib/studio-layout";
import { cardOptions, cardSpotsOf } from "@/lib/studio-preview";
import { studioSfxCues } from "@/lib/studio-sounds";
import { FACE_REF, type FaceFit } from "@/lib/templates";
import type { StudioEl } from "@/remotion/studio/StudioReel";

const STEP = 0.32;
function partsOf(lines: { line: string; role: StudioPartInput["role"]; media: string[] }[]): StudioLayoutPart[] {
  const direction = applyStudioRules(lines.map((l, i) => ({ n: i + 1, role: l.role, line: l.line, clips: l.media.length })), null);
  let t = 0;
  return lines.map((l, i) => {
    const start = t;
    const words = l.line.split(" ").map((text, j) => ({ text, start_s: start + j * STEP, end_s: start + j * STEP + 0.28 }));
    t = start + words.length * STEP + 0.3;
    return { n: i + 1, role: l.role, start_s: start, end_s: t, words, choice: direction.parts[i]!, media: l.media };
  });
}
const LINES = [
  { line: "Mera naam Sana hai", role: "hook" as const, media: [] },
  { line: "Har mausam mein sehat ka khayal rakhna zaroori hai", role: "point" as const, media: ["a", "b"] },
  { line: "Subah ki walk aap ka din bana deti hai", role: "point" as const, media: ["c"] },
  { line: "Follow karein mazeed tips ke liye", role: "cta" as const, media: [] },
];
/** Near, far, left, right, high and low speakers. */
const FACES: FaceFit[] = [FACE_REF, { x: 540, y: 520, size: 460 }, { x: 540, y: 900, size: 180 }, { x: 380, y: 760, size: 300 }, { x: 720, y: 640, size: 340 }, { x: 540, y: 380, size: 260 }];
const layouts = [
  { name: "Black Studio", lay: layoutBlack },
  { name: "Studio Pop", lay: layoutStudio },
];
const input = (show: (typeof PICTURE_STYLES)[number], face: FaceFit | null, cutout = true) => ({
  parts: partsOf(LINES),
  face,
  cutout,
  followText: "Follow for more",
  seed: "s",
  cardShows: [{ part: 2, show }, { part: 3, show }],
});
type Kind<K extends StudioEl["kind"]> = Extract<StudioEl, { kind: K }>;
const cardsOf = (els: StudioEl[]): Box[] =>
  els.flatMap((el): { x: number; y: number; w: number; h: number }[] => (el.kind === "mobile" ? [el] : el.kind === "polaroid" ? el.items : [])).map((c) => ({ x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: c.y - c.h / 2, y1: c.y + c.h / 2 }));

describe("the phone, the full screen clip and the Polaroid photos", () => {
  it("are offered on both studio templates, each with a plain name", () => {
    for (const template of ["black_studio", "studio_pop"]) for (const style of PICTURE_STYLES) expect(cardShowsFor(template)).toContain(style);
    for (const style of PICTURE_STYLES) expect(CARD_SHOW_LABELS[style].length).toBeGreaterThan(5);
    expect(isPictureStyle("stairs")).toBe(false);
  });

  it.each(layouts)("$name draws what the team asked for and says so in the QA box", ({ lay }) => {
    for (const style of PICTURE_STYLES)
      for (const cutout of [true, false]) {
        const l = lay(input(style, FACE_REF, cutout));
        expect(l.card_places.filter((c) => c.part === 2 || c.part === 3).map((c) => c.show)).toEqual([style, style]);
        for (const i of [1, 2]) expect(l.beats[i]!.els.filter((el) => el.kind === style)).toHaveLength(1);
      }
  });

  it.each(layouts)("$name keeps the phone and the photos off the face and inside the frame, for any speaker", ({ lay }) => {
    for (const face of FACES)
      for (const style of ["mobile", "polaroid"] as const) {
        const l = lay(input(style, face));
        for (const i of [1, 2]) {
          const beat = l.beats[i]!;
          const shot = l.shots.filter((s) => s.start <= beat.start + 0.03).at(-1)!;
          const spot = l.word_spots.find((w) => w.part === i + 1)?.head;
          const box = spot ?? headBox(face, shot.scale);
          const x = spot ? 0 : (shot.x ?? 0);
          const seen: Box = { x0: box.x0 + x + 10, x1: box.x1 + x - 10, y0: box.y0 + 20, y1: box.y1 - 10 };
          const cards = cardsOf(beat.els);
          expect(cards.length).toBeGreaterThan(0);
          for (const c of cards) {
            expect(touches(c, seen)).toBe(false);
            expect(c.x0).toBeGreaterThanOrEqual(30);
            expect(c.x1).toBeLessThanOrEqual(1050);
            expect(c.y0).toBeGreaterThanOrEqual(60);
            expect(c.y1).toBeLessThanOrEqual(1880);
          }
        }
      }
  });

  it("the full screen clip is short, comes after the opening and gives the speaker back before the part ends", () => {
    for (const dur of [1, 1.4, 2, 3, 5, 9])
      for (const word of [undefined, 0.1, dur / 2, dur - 0.3]) {
        const w = fullWindow(10, 10 + dur, word === undefined ? undefined : 10 + word);
        expect(w.from).toBeGreaterThan(10);
        expect(w.to).toBeLessThan(10 + dur);
        expect(w.to - w.from).toBeLessThanOrEqual(2);
        if (dur >= 2) expect(w.to - w.from).toBeGreaterThanOrEqual(1);
      }
  });

  it.each(layouts)("$name draws the full screen clip over everything and captions every word said under it", ({ lay }) => {
    const l = lay(input("full", FACE_REF));
    for (const i of [1, 2]) {
      const els = l.beats[i]!.els;
      const clip = els.at(-1) as Kind<"full">;
      expect(clip.kind).toBe("full");
      expect(clip.until).toBe(clip.out);
      expect(eventTimes(els)).toContain(clip.out);
      for (const [a, b] of l.quiet) expect(b <= clip.at || a >= clip.out).toBe(true);
    }
    expect(speakDuring([[0, 10], [12, 13]], 4, 6)).toEqual([[0, 4], [6, 10], [12, 13]]);
  });

  it("only a clip big enough goes full screen by itself; the sharpest is taken first", () => {
    expect(fillsScreen({ width: 1080, height: 1920 })).toBe(true);
    expect(fillsScreen({ width: 1920, height: 1080 })).toBe(true);
    expect(fillsScreen({ width: 1280, height: 720 })).toBe(false);
    expect(fillsScreen(undefined)).toBe(false);
    expect(crispFirst(["a", "b", "c"], ["c"])).toEqual(["c", "a", "b"]);
  });

  it("Black Studio uses them by itself, sparingly: the phone for phone talk, one Polaroid and one full screen clip in a longer video", () => {
    const point = (line: string, ...media: string[]) => ({ line, role: "point" as const, media });
    const long = partsOf([
      LINES[0]!,
      point("Main ne apna ghar mehman ke liye khol diya tha us din", "a", "b", "c"),
      point("Log apne mobile par booking kar lete hain", "d", "e"),
      point("Ek kamra aur ek bistar se shuru kiya", "f"),
      point("Phir har shehar mein log apna kamra dene lage aur kaam barh gaya", "g", "h"),
      point("Nashta bhi saath mein milta tha", "i", "j"),
      LINES[3]!,
    ]);
    const crisp = "abcdefghij".split("").filter((l) => l !== "f");
    const scenes = blackScenes(long, { cutout: true, crisp, stills: ["f"] });
    expect(scenes[2]).toBe("mobile");
    expect(scenes.filter((s) => s === "full")).toHaveLength(1);
    expect(scenes.indexOf("full")).toBe(4);
    expect(scenes[3]).toBe("polaroid");
    // The others keep the look's own cards, and the opening and the ask stay words.
    expect(scenes.filter((s) => s === "stairs" || s === "column" || s === "behind").length).toBeGreaterThanOrEqual(2);
    // No sharp clip = no full screen; the team's own choice is never changed; a short video keeps the look's cards.
    expect(blackScenes(long, { cutout: true })).not.toContain("full");
    expect(blackScenes(long, { cutout: true, crisp, shows: [{ part: 5, show: "stairs" }] })[4]).toBe("stairs");
    expect(blackScenes(partsOf(LINES), { cutout: true, crisp }).some((s) => isPictureStyle(s))).toBe(false);
  });

  it("the QA preview has a place for each, and the video's sound follows them", () => {
    for (const black of [true, false]) expect(cardOptions(1, true, black)).toEqual(expect.arrayContaining([...PICTURE_STYLES]));
    const beat = layoutBlack(input("full", FACE_REF)).beats[2]!;
    const spots = cardSpotsOf(beat, { c: "clip-c" });
    expect(spots).toEqual([{ x: 540, y: 960, w: 1080, h: 1920, tilt: 0, id: "clip-c" }]);
    expect(previewCards({ auto: [], full: spots }, "full", [], ["clip-c"])).toEqual(spots);
    const phone = layoutBlack(input("mobile", FACE_REF)).beats[2]!.els;
    const at = (phone.find((el) => el.kind === "mobile") as Kind<"mobile">).at;
    expect(studioSfxCues({ beats: [{ start: 0, end: 20, els: phone }], whips: [], washes: [], zooms: [] }, 60).some((c) => Math.abs(c.at_s - at) < 0.3)).toBe(true);
  });

  it("a long word over a speaker who stands aside stays whole in the frame", () => {
    for (const face of FACES)
      for (const style of ["mobile", "polaroid"] as const)
        for (const beat of layoutBlack(input(style, face)).beats.slice(1, 3))
          for (const el of beat.els)
            if (el.kind === "big" && !el.behind) {
              const box = bigWordBox(el, "archivo");
              expect(box.x0).toBeGreaterThanOrEqual(19);
              expect(box.x1).toBeLessThanOrEqual(1061);
            }
  });

  it("a card beside the head gets smaller before it touches it", () => {
    const head = { x0: 330, x1: 760, y0: 300, y1: 1200 };
    const c = besideSpot(head, -1, { w: 350, h: 720 });
    expect(touches({ x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: c.y - c.h / 2, y1: c.y + c.h / 2 }, head)).toBe(false);
  });
});
