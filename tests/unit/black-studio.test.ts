import { describe, expect, it } from "vitest";
import { blackScenes, columnSpots, HEAD_AT, layoutBlack, phrasesOf, stairSpots, withRibbon, wordsAround, writtenStretches } from "@/lib/black-layout";
import { goodPictures, lookOfPixels } from "@/lib/dark-clip";
import { bodyDrop, lowerMask, MASK_H, MASK_W, type PersonMask } from "@/lib/person-mask";
import { captionPage } from "@/lib/studio-blocks";
import { cardShowsFor } from "@/lib/card-fix";
import { fixedWord } from "@/lib/word-fix";
import { applyStudioRules, type StudioPartInput } from "@/lib/studio-director";
import { eventTimes, headBox, touches, tagsFor, type Box, type StudioLayoutPart } from "@/lib/studio-layout";
import { cardSpotsOf, studioPreviewPlan } from "@/lib/studio-preview";
import { studioSfxCues } from "@/lib/studio-sounds";
import { FACE_REF, isStudioTemplate, type FaceFit } from "@/lib/templates";
import type { StudioEl } from "@/remotion/studio/StudioReel";

const LINES: { line: string; role: StudioPartInput["role"]; media: string[] }[] = [
  { line: "Mera naam Sana hai", role: "hook", media: [] },
  { line: "Main ek family doctor hoon", role: "point", media: ["a"] },
  { line: "Pani kam peene se sar dard hota hai aur thakan bhi", role: "point", media: ["b", "c", "d"] },
  { line: "Isliye roz subah do glass pani zaroor piyein", role: "point", media: [] },
  { line: "Doston ke saath walk karein ya ghar par exercise karein", role: "point", media: ["e", "f", "g"] },
  { line: "Follow karein mazeed tips ke liye", role: "cta", media: [] },
];
const STEP = 0.32;

function parts(): StudioLayoutPart[] {
  const direction = applyStudioRules(LINES.map((l, i) => ({ n: i + 1, role: l.role, line: l.line, clips: l.media.length })), null);
  let t = 0;
  return LINES.map((l, i) => {
    const start = t;
    const words = l.line.split(" ").map((text, j) => ({ text, start_s: start + j * STEP, end_s: start + j * STEP + 0.28 }));
    t = start + words.length * STEP + 0.3;
    return { n: i + 1, role: l.role, start_s: start, end_s: t, words, choice: direction.parts[i]!, media: l.media };
  });
}
const lay = (face: FaceFit | null, cutout = true, more: Partial<Parameters<typeof layoutBlack>[0]> = {}) =>
  layoutBlack({ parts: parts(), face, cutout, followText: "Follow for more", seed: "s", ...more });

/** Near, far, left, right, high and low speakers. */
const FACES: FaceFit[] = [
  FACE_REF,
  { x: 540, y: 520, size: 460 },
  { x: 540, y: 900, size: 180 },
  { x: 380, y: 760, size: 300 },
  { x: 720, y: 640, size: 340 },
  { x: 540, y: 380, size: 260 },
];
type Framed = Extract<StudioEl, { kind: "framed" }>;
const cardsOf = (els: StudioEl[]) => els.filter((el): el is Framed => el.kind === "framed" && !el.behind).flatMap((el) => el.items);

describe("Black Studio layout", () => {
  it("is a studio template with its own ways of showing pictures", () => {
    expect(isStudioTemplate("black_studio")).toBe(true);
    expect(cardShowsFor("black_studio")).toEqual(["auto", "stairs", "column", "behind", "mobile", "full", "polaroid", "none"]);
    expect(cardShowsFor("studio_pop")).toContain("circle");
    expect(cardShowsFor("studio_pop")).not.toContain("stairs");
  });

  it("chooses the scene by the pictures: one behind the head, several on the stairs or down the side", () => {
    expect(blackScenes(parts(), { cutout: true })).toEqual(["name", "behind", "stairs", expect.stringMatching(/legs|stack|name/), "column", "stack"]);
    // Photos never go down the side when clips are few; the team's choice wins.
    expect(blackScenes(parts(), { cutout: true, stills: ["e", "f", "g"] })[4]).toBe("stairs");
    expect(blackScenes(parts(), { cutout: true, shows: [{ part: 3, show: "column" }] })[2]).toBe("column");
    expect(blackScenes(parts(), { cutout: true, shows: [{ part: 3, show: "none" }] })[2]).toMatch(/legs|stack|name/);
    // Without the cut-out nothing hides behind the head.
    expect(blackScenes(parts(), { cutout: false })).not.toContain("behind");
  });

  it("never puts a card on the face and never off the frame, for near, far and off-centre speakers", () => {
    const check = (spots: { x: number; y: number; w: number; h: number }[], face: Box) => {
      for (const c of spots) {
        const box = { x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: c.y - c.h / 2, y1: c.y + c.h / 2 };
        expect(touches(box, face)).toBe(false);
        expect(c.y - c.h / 2).toBeGreaterThanOrEqual(60);
        expect(c.y + c.h / 2).toBeLessThanOrEqual(1700);
        // At least a good part of every card is in the frame.
        expect(Math.min(1080, box.x1) - Math.max(0, box.x0)).toBeGreaterThan(c.w * 0.6);
      }
    };
    for (const face of FACES) {
      const l = lay(face);
      l.beats.forEach((b, i) => {
        const head = l.word_spots.find((w) => w.part === i + 1)?.head;
        const cards = cardsOf(b.els);
        if (!cards.length) return;
        const shot = l.shots.filter((s) => s.start <= b.start + 0.03).at(-1)!;
        const box = head ?? headBox(face, shot.scale);
        const x = head ? 0 : (shot.x ?? 0);
        // The face: the head without its hair.
        check(cards, { x0: box.x0 + x + 10, x1: box.x1 + x - 10, y0: box.y0 + 20, y1: box.y1 - 10 });
      });
    }
  });

  it("makes room above the head by the speaker's size, whatever the clip", () => {
    for (const face of FACES) {
      const l = lay(face);
      const tops = l.beats.map((b) => {
        const shot = l.shots.filter((s) => s.start <= b.start + 0.03).at(-1)!;
        return headBox(face, shot.scale).y0;
      });
      // The stairs (part 3) need the most room.
      expect(tops[2]!).toBeGreaterThan(560);
      expect(tops[2]!).toBeLessThanOrEqual(1100);
    }
    expect(HEAD_AT.stairs).toBeGreaterThan(HEAD_AT.column);
  });

  it("keeps something new coming and gives every beat its cut", () => {
    const l = lay(FACE_REF);
    expect(l.busy.longest_gap_s).toBeLessThanOrEqual(1.25);
    expect(l.blurs).toHaveLength(LINES.length - 1);
    expect(l.cuts!.map((c) => c.kind)).toContain("streaks");
    expect(new Set(l.cuts!.map((c) => c.kind)).size).toBeGreaterThan(1);
    for (const b of l.beats) for (const at of eventTimes(b.els)) expect(at).toBeGreaterThanOrEqual(b.start - 0.001);
  });

  it("writes the words round the big word only once, as they are said", () => {
    const p = parts()[0]!;
    const around = wordsAround(p.words, "Sana");
    expect(around.lead.map((w) => w.text)).toEqual(["Mera", "naam"]);
    expect(around.main?.text).toBe("Sana");
    expect(around.tail.map((w) => w.text)).toEqual(["hai"]);
    expect(wordsAround(p.words, "Airbnb").main).toBeNull();
    expect(tagsFor({ words: parts()[1]!.words, choice: { ...parts()[1]!.choice, big: "doctor" } }, 2)).toEqual(["FAMILY"]);
  });

  it("a long part keeps writing: a new big word every few seconds, every word said once", () => {
    const line = "Phir ek din shehar mein bada design conference hua aur saare hotels bhar gaye. Unhon ne socha ke apne ghar mein mehman rakh lete hain aur nashta bhi dein";
    const words = line.split(" ").map((text, j) => ({ text, start_s: j * STEP, end_s: j * STEP + 0.28 }));
    const end = words.length * STEP + 0.2;
    const phrases = phrasesOf(words, 0, end);
    expect(phrases.length).toBeGreaterThanOrEqual(3);
    for (const p of phrases) expect(p.until_s - p.start_s).toBeLessThanOrEqual(4);
    const said = phrases.flatMap((p) => [...p.lead, p.main, ...p.tail]);
    expect(new Set(said).size).toBe(said.length);

    const choice = applyStudioRules([{ n: 1, role: "hook", line, clips: 0 }, { n: 2, role: "point", line, clips: 3 }], null).parts;
    const l = layoutBlack({
      parts: [
        { n: 1, role: "hook", start_s: 0, end_s: end, words, choice: choice[0]!, media: [] },
        { n: 2, role: "point", start_s: end, end_s: end * 2, words: words.map((w) => ({ ...w, start_s: w.start_s + end, end_s: w.end_s + end })), choice: choice[1]!, media: ["a", "b", "c"] },
      ],
      cardShows: [{ part: 2, show: "column" }],
      face: FACE_REF,
      cutout: true,
      followText: "",
      seed: "s",
    });
    for (const b of l.beats) {
      const bigs = b.els.filter((el): el is Extract<StudioEl, { kind: "big" }> => el.kind === "big");
      expect(bigs.length).toBeGreaterThanOrEqual(2);
      // One big word at a time: each has left before the next one lands.
      for (let i = 1; i < bigs.length; i++) {
        expect(bigs[i - 1]!.out!).toBeLessThan(bigs[i]!.at + 0.01);
        expect(bigs[i - 1]!.out! - bigs[i - 1]!.at).toBeGreaterThanOrEqual(0.6);
      }
      for (const el of bigs) expect(el.out!).toBeLessThanOrEqual(b.end);
    }
  });

  it("the captions rest only while the part writes the words itself", () => {
    const words = "a b c d e f g h".split(" ").map((text, i) => ({ text, start_s: i, end_s: i + 0.8 }));
    expect(writtenStretches(words, [], 0, 8)).toEqual([]);
    expect(writtenStretches(words, words.slice(0, 7), 0, 8)).toEqual([[0, 8]]);
    expect(writtenStretches(words, [words[2]!, words[6]!], 0, 8)).toEqual([[1.95, 2.98], [5.95, 8]]);
  });

  it("the ribbon comes in every video with three cuts or more, in the place of a cut that comes twice", () => {
    const kinds = (list: string[]) => withRibbon(list.map((kind) => ({ kind }))).map((c) => c.kind);
    expect(kinds(["beam", "streaks", "beam", "streaks"])).toEqual(["beam", "streaks", "ribbon", "streaks"]);
    expect(kinds(["beam", "streaks"])).toEqual(["beam", "streaks"]);
    expect(kinds(["ribbon", "streaks", "streaks"])).toEqual(["ribbon", "streaks", "streaks"]);
  });

  it("a part with brighter pictures does not show an almost black one; alone it stays", () => {
    const light = (n: number) => ({ light: n, green: 0 });
    expect(goodPictures(["a", "b", "c"], { a: light(5), b: light(29), c: light(120) }, true)).toEqual(["b", "c"]);
    expect(goodPictures(["a", "b"], { a: light(5), b: light(3) }, true)).toEqual(["a", "b"]);
    expect(goodPictures(["a", "b"], { a: null, b: light(90) }, true)).toEqual(["a", "b"]);
    // On Studio Pop's light background a dark clip is fine.
    expect(goodPictures(["a", "b"], { a: light(5), b: light(90) }, false)).toEqual(["a", "b"]);
  });

  it("a clip filmed for a green screen is left out on both studio looks; grass is not a green screen", () => {
    const px = (...list: number[][]) => new Uint8Array(list.flat());
    const screen = lookOfPixels(px([40, 200, 60], [0, 0, 0]))!;
    const grass = lookOfPixels(px([90, 140, 50], [120, 170, 70]))!;
    expect(screen.green).toBe(0.5);
    expect(grass.green).toBe(0);
    for (const black of [true, false]) expect(goodPictures(["a", "b"], { a: screen, b: grass }, black)).toEqual(["b"]);
    expect(goodPictures(["a"], { a: screen }, true)).toEqual(["a"]);
  });

  it("a speaker cut flat at a table is moved down to the frame's bottom, words and cards with them", () => {
    const body = (end: number, at_s = 0): PersonMask => {
      const data = new Uint8Array(MASK_W * MASK_H);
      for (let y = 55; y < end; y++) for (let x = y < 90 ? 42 : 12; x < (y < 90 ? 66 : 96); x++) data[y * MASK_W + x] = 255;
      return { at_s, data };
    };
    // Ends at 1550 of 1920; one frame with a piece of the table counts for nothing.
    expect(bodyDrop([body(155), body(155, 0.5), body(MASK_H, 1)])).toBe(390);
    expect(bodyDrop([body(MASK_H)])).toBe(0);
    expect(bodyDrop([body(188)])).toBe(0);
    expect(bodyDrop([])).toBe(0);
    expect(bodyDrop([lowerMask(body(155), 390)])).toBe(0);
  });

  it("captions never repeat a word that was just written big", () => {
    const said = ["aap", "chahte", "sehat", "achi", "rahe", "to", "rozana"].map((text, i) => ({ text, start_s: i * 0.4, end_s: i * 0.4 + 0.4 }));
    const quiet: [number, number][] = [[0, 1.18]];
    expect(captionPage(said, quiet, 1.0)).toBeNull();
    expect(captionPage(said, quiet, 1.19)).toMatchObject({ words: [{ text: "achi" }, { text: "rahe" }, { text: "to" }], now: 0 });
    expect(captionPage(said, quiet, 2.1)).toMatchObject({ now: 2 });
    expect(captionPage(said, quiet, 2.5)).toMatchObject({ words: [{ text: "rozana" }], now: 0 });
    // Nothing crosses into the next written stretch.
    expect(captionPage(said, [[0, 1.18], [1.99, 9]], 1.3)?.words.map((w) => w.text)).toEqual(["achi", "rahe"]);
  });

  it("Words on screen: behind the person brings the word down behind the head with its small lines, the video and the QA preview agree", () => {
    for (const face of FACES) {
      const plain = lay(face);
      plain.word_spots.forEach((spot) => {
        const beat = spot.part - 1;
        const bigOf = (l: ReturnType<typeof lay>) => l.beats[beat]!.els.find((el): el is Extract<StudioEl, { kind: "big" }> => el.kind === "big")!;
        for (const place of ["behind", "front", "above", "chest"] as const) {
          const fix = { part: spot.part, place, size: 1, dx: 0, dy: 0, hide: false };
          const l = lay(face, true, { wordFixes: [fix] });
          const big = bigOf(l);
          const shown = fixedWord(spot.word, fix, spot.head);
          expect({ y: Math.round(big.y), size: big.size, behind: big.behind === true }).toEqual({ y: Math.round(shown.y), size: shown.size, behind: shown.behind });
          if (place === "behind") {
            expect(big.behind).toBe(true);
            expect(big.y + big.size * 0.42).toBeGreaterThan(spot.head.y0);
          }
          // The small lines never land on the face.
          if (place === "behind")
            for (const el of l.beats[beat]!.els)
              if (el.kind === "label") expect(el.y > spot.head.y1 || el.y < spot.head.y0 + 20).toBe(true);
        }
      });
    }
  });

  it("leaves a part without the speaker as it is", () => {
    const given = parts();
    given[2] = { ...given[2]!, speaker: { present: false, face: null } };
    const l = layoutBlack({ parts: given, face: FACE_REF, cutout: true, followText: "", seed: "s" });
    expect(l.as_is).toEqual([[given[2]!.start_s, expect.any(Number)]]);
    expect(l.beats[2]!.els).toEqual([]);
  });

  it("has a sound for the cards and a QA preview of every way to show them", () => {
    const l = lay(FACE_REF);
    const cues = studioSfxCues({ ...l }, 60);
    expect(cues.filter((c) => c.kind === "swipe").length).toBeGreaterThan(3);
    const idOf = Object.fromEntries("abcdefg".split("").map((x) => [x, `id-${x}`]));
    expect(cardSpotsOf(l.beats[2]!, idOf).map((s) => s.id)).toEqual(["id-b", "id-c", "id-d"]);
    const plan = studioPreviewPlan({
      system: l,
      cutout: true,
      black: true,
      parts: LINES.map((x, i) => ({ n: i + 1, pictures: x.media })),
      idOf,
      workDir: "w",
      options: (part, show) => lay(FACE_REF, true, { cardShows: [{ part, show }] }),
    });
    const three = plan.previews.find((p) => p.part === 3)!;
    expect(Object.keys(three.cards!).sort()).toEqual(["auto", "behind", "column", "full", "mobile", "polaroid", "stairs"]);
  });

  it("the stairs go down and to the side, the column down one side", () => {
    const head = headBox(FACE_REF, 0.8);
    const s = stairSpots({ ...head, y0: 790, y1: 1100 }, 3);
    expect(s[0]!.x).toBeLessThan(s[1]!.x);
    expect(s[1]!.x).toBeLessThan(s[2]!.x);
    expect(s[2]!.y).toBeGreaterThan(s[0]!.y);
    // Never cut by the frame, whichever way round and however wide the head is.
    for (const flip of [false, true])
      for (const x1 of [680, 742, 800, 860])
        for (const y0 of [560, 700, 790, 900])
          for (const c of stairSpots({ x0: 330, x1, y0, y1: y0 + 330 }, 3, flip)) {
            expect(c.x - c.w / 2).toBeGreaterThan(20);
            expect(c.x + c.w / 2).toBeLessThan(1060);
          }
    const c = columnSpots({ ...head, y0: 600, y1: 900 }, 3);
    expect(c.every((x) => x.x < 400)).toBe(true);
    expect(columnSpots({ ...head, y0: 600, y1: 900 }, 3, true).every((x) => x.x > 680)).toBe(true);
  });
});
