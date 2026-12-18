import { describe, expect, it } from "vitest";
import { studioDirectorInput, studioDirectorOutput } from "@/lib/ai-schemas";
import { mockStudioDirector } from "@/lib/claude-mocks";
import { applyStudioRules, directStudio, numberIn, saidIn, studioDirectorInputFor, type StudioPartInput } from "@/lib/studio-director";
import { cardBoxes, fit, headBox, layoutStudio, SHOT, textBox, touches, wideWordEm, type StudioLayoutPart } from "@/lib/studio-layout";
import { studioSfxCues } from "@/lib/studio-sounds";
import { FACE_REF } from "@/lib/templates";

const PARTS: StudioPartInput[] = [
  { n: 1, role: "hook", line: "Ye kahani hai Airbnb ki", clips: 0, keyword: "Airbnb" },
  { n: 2, role: "point", line: "Do doston ke paas rent nahi tha, phone pe reels dekhte", clips: 3 },
  { n: 3, role: "point", line: "Saal 2007 mein San Francisco ki video", clips: 2 },
  { n: 4, role: "point", line: "Unhon ne air mattress bichaye", clips: 1 },
  { n: 5, role: "point", line: "Aur pehle guest aa gaye", clips: 0 },
  { n: 6, role: "cta", line: "Follow kar lo aur seekho", clips: 0 },
];

const words = (line: string, start: number, step = 0.4) =>
  line.split(" ").map((text, i) => ({ text, start_s: start + i * step, end_s: start + i * step + 0.35 }));

describe("studio director rules", () => {
  it("knows which words are said and finds the number", () => {
    expect(saidIn("rent nahi", "Do doston ke paas rent nahi tha")).toBe(true);
    expect(saidIn("rent paise", "Do doston ke paas rent nahi tha")).toBe(false);
    expect(numberIn("Saal 2007 mein")).toBe("2007");
    expect(numberIn("koi number nahi")).toBeUndefined();
  });

  it("opens on a big word, ends on the follow bar, gives numbers their screen and media blocks their clips", () => {
    const d = applyStudioRules(PARTS, null);
    expect(d.by).toBe("rules");
    // The phone only because part 2 talks about the phone and reels; part 5 has no picture and says nothing special: its words.
    expect(d.parts.map((p) => p.block)).toEqual(["big_word", "phone", "number", "photos", "kinetic", "follow"]);
    expect(d.parts[2]!.big).toBe("2007");
    for (let i = 1; i < d.parts.length; i++) expect(d.parts[i]!.block).not.toBe(d.parts[i - 1]!.block);
  });

  it("keeps Claude's block when allowed and replaces it when not", () => {
    const d = applyStudioRules(PARTS, [
      { n: 1, block: "reels", big: "Airbnb" }, // the hook may not show reels
      { n: 2, block: "wall", big: "rent", label: "do doston", sticker: "nahi" },
      { n: 3, block: "wall", big: "San Francisco" }, // twice in a row: Claude chose it for this line, kept
      { n: 4, block: "reels", big: "mattress" }, // one clip only: no reels
      { n: 5, block: "number", big: "guest" }, // no number said
      { n: 6, block: "follow", big: "Follow", sticker: "kar lo" },
    ]);
    expect(d.by).toBe("ai");
    expect(d.parts[0]!.block).toBe("big_word");
    expect(d.parts[1]).toMatchObject({ block: "wall", big: "rent", label: "do doston", sticker: "nahi" });
    expect(d.parts[2]!.block).toBe("wall");
    expect(d.parts[3]!.block).toBe("photos");
    expect(d.parts[4]!.block).not.toBe("number");
    expect(d.parts[5]).toMatchObject({ block: "follow", big: "Follow", sticker: "kar lo" });
  });

  it("follows what is said, not a list of blocks (owner, 17 Dec 2026): no phone, reels or app card unless the line is about them", () => {
    const doctor: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Sardiyon mein bachon ko bukhar kyun hota hai", clips: 0 },
      { n: 2, role: "point", line: "Thanda paani aur kam neend sab se bari wajah hai", clips: 3 },
      { n: 3, role: "point", line: "Doodh mein haldi dalein aur garam rakhein", clips: 2 },
      { n: 4, role: "point", line: "Aaram karein aur doctor se milein", clips: 0 },
      { n: 5, role: "point", line: "Agar 3 din bukhar rahe to fauran check karwayen", clips: 1 },
      { n: 6, role: "cta", line: "Follow karein aur sehat mand rahein", clips: 0 },
    ];
    for (const answer of [null, doctor.map((p) => ({ n: p.n, block: "reels" as const, card: "none" as const }))]) {
      const d = applyStudioRules(doctor, answer);
      for (const p of d.parts) {
        expect(["phone", "search_bar"]).not.toContain(p.block);
        expect(p.card).toBe("none");
      }
      // A number is said in part 5 ("3"): its screen; the pictures picked for a line are shown by
      // how many there are (owner, 18 Dec 2026): 3 spin in as reel cards, 2 come in on the two sides.
      expect(d.parts[4]!.block).toBe("number");
      expect(d.parts[1]!.block).toBe("reels");
      expect(d.parts[2]!.block).toBe("photos");
    }
    // An app or a document in the line: its card; social talk: the phone may show.
    const app = applyStudioRules(
      [
        { n: 1, role: "hook", line: "Ye app sab badal degi", clips: 0 },
        { n: 2, role: "point", line: "Apni website par booking lagayen", clips: 0 },
        { n: 3, role: "point", line: "Instagram par reels roz dalein", clips: 2 },
      ],
      null,
    );
    expect(app.parts[1]).toMatchObject({ block: "cards", card: "menu" });
    expect(app.parts[2]!.block).toBe("phone");
  });

  it("never shows words that are not said in the part", () => {
    const d = applyStudioRules(PARTS, [
      { n: 1, block: "big_word", big: "Uber", label: "a famous startup", sticker: "wow" },
      { n: 2, block: "reels", big: "rent nahi tha bilkul" }, // too long and not said
    ]);
    expect(d.parts[0]!.big).toBe("Airbnb"); // the planner's keyword instead
    expect(d.parts[0]!.label).toBe("Ye kahani hai"); // the first words instead
    expect(d.parts[0]!.sticker).toBeUndefined();
    for (const [i, p] of d.parts.entries()) {
      for (const text of [p.big, p.label, p.sticker]) if (text) expect(saidIn(text, PARTS[i]!.line)).toBe(true);
    }
  });

  it("falls back to the rules when Claude fails, and the mock answer passes the schema", async () => {
    const failing = async () => {
      throw new Error("no key");
    };
    expect((await directStudio({ parts: PARTS, durationS: 20, ask: failing })).by).toBe("rules");
    expect((await directStudio({ parts: PARTS, durationS: 20 })).by).toBe("rules");
    const asked = await directStudio({ parts: PARTS, durationS: 20, ask: async (input) => mockStudioDirector(input).parts });
    expect(asked.by).toBe("ai");
    const input = studioDirectorInput.parse(studioDirectorInputFor(PARTS, 20));
    expect(input.parts[5]!.says_follow).toBe(true);
    expect(input.parts[2]!.has_number).toBe(true);
    const answer = studioDirectorOutput.parse(mockStudioDirector(input));
    expect(applyStudioRules(PARTS, answer.parts).parts.map((p) => p.block)[0]).toBe("big_word");
  });
});

function layoutParts(): StudioLayoutPart[] {
  const d = applyStudioRules(PARTS, [
    { n: 1, block: "big_word", big: "Airbnb", label: "Ye kahani hai" },
    { n: 2, block: "reels", big: "rent" },
    { n: 3, block: "phone", big: "2007" },
    { n: 4, block: "photos", big: "mattress", label: "Unhon ne air" },
    { n: 5, block: "search_bar", big: "guest" },
    { n: 6, block: "follow", big: "Follow", sticker: "kar lo" },
  ]);
  let t = 0;
  return PARTS.map((p, i) => {
    const w = words(p.line, t);
    const part: StudioLayoutPart = {
      n: p.n,
      role: p.role,
      start_s: t,
      end_s: t + w.length * 0.4 + 0.2,
      words: w,
      choice: d.parts[i]!,
      media: Array.from({ length: p.clips }, (_, k) => `part-${p.n}-${k}`),
    };
    t = part.end_s;
    return part;
  });
}

describe("studio layout", () => {
  it("a big word always fits the 1080 px frame, however long or wide its letters (17 Dec 2026: POHANCHANE was cut off)", () => {
    // The real width of the word that was cut: about 7.5 em, so at most ~130 px tall.
    expect(wideWordEm("POHANCHANE")).toBeCloseTo(7.54, 1);
    expect(fit("POHANCHANE", 230) * wideWordEm("POHANCHANE")).toBeLessThanOrEqual(980);
    // Narrow letters may still be big: "BILLIONS" keeps a big size.
    expect(fit("BILLIONS", 230)).toBeGreaterThan(fit("POHANCHANE", 230));
    for (const word of ["POHANCHANE", "MWMWMWMWMWMW", "Entrepreneurship", "Airbnb"]) {
      const parts = layoutParts().map((p) => ({ ...p, choice: { ...p.choice, big: word } }));
      for (const cutout of [true, false]) {
        const out = layoutStudio({ parts, face: cutout ? FACE_REF : null, cutout, followText: "follow", seed: "v1" });
        for (const el of out.beats.flatMap((b) => b.els)) {
          if (el.kind !== "big" || el.italic) continue;
          expect(el.size * wideWordEm(el.text), `${el.text} at ${el.size}px`).toBeLessThanOrEqual(1000);
        }
      }
    }
  });

  it("puts the big words behind the head with a cut-out, timed when they are said", () => {
    const parts = layoutParts();
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow @test", followAt: parts[5]!.words[0]!.start_s, seed: "v1" });
    expect(out.beats).toHaveLength(parts.length);
    expect(out.whips.length + out.washes.length).toBe(parts.length - 1);
    const hookBig = out.beats[0]!.els.find((e) => e.kind === "big");
    expect(hookBig).toMatchObject({ text: "AIRBNB", behind: true });
    // "Airbnb" is the 4th word of the hook.
    expect(hookBig!.at).toBeCloseTo(parts[0]!.words[3]!.start_s, 3);
    // Every block starts inside its part.
    out.beats.forEach((beat, i) => {
      for (const el of beat.els) {
        expect(el.at).toBeGreaterThanOrEqual(parts[i]!.start_s - 0.001);
        expect(el.at).toBeLessThan(parts[i]!.end_s);
      }
    });
    // The speaker is smaller for the phone, and the bars hide the captions.
    expect(out.shots[2]!.scale).toBeLessThan(out.shots[0]!.scale);
    expect(out.quiet.length).toBeGreaterThanOrEqual(3);
    const follow = out.beats[5]!.els.find((e) => e.kind === "follow");
    expect(follow).toMatchObject({ text: "follow @test" });
  });

  it("camera and words like the brown-chair reel (17 Dec 2026): thin-line words carry when each is said; a word block pushes in slowly, then jolts", () => {
    const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, choice: { ...p.choice, block: "kinetic" as const } } : p));
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const label = out.beats[0]!.els.find((e) => e.kind === "label");
    expect(label && label.kind === "label" ? label.times?.length : 0).toBe(label && label.kind === "label" ? label.text.split(/\s+/).length : -1);
    const p2 = parts[1]!;
    const push = out.zooms.find((z) => z.start === p2.start_s && z.ease === undefined);
    expect(push?.to).toBeGreaterThan(1);
    expect(out.zooms.some((z) => z.start > p2.start_s && z.start < p2.end_s && z.ease === "snap")).toBe(true);
  });

  it("the mouse writes the big word letter by letter, then jolts when it lets go (17 Dec 2026)", () => {
    const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, choice: { ...p.choice, block: "kinetic" as const } } : p));
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const p2 = parts[1]!;
    const els = out.beats.flatMap((b) => b.els);
    const drag = els.find((e) => e.kind === "drag");
    const word = els.find((e) => e.kind === "retro");
    expect(drag && drag.kind === "drag").toBe(true);
    if (!drag || drag.kind !== "drag" || !word || word.kind !== "retro") return;
    expect(drag.at).toBeGreaterThanOrEqual(p2.start_s);
    expect(drag.pressAt).toBeGreaterThan(drag.at);
    expect(drag.releaseAt).toBeGreaterThan(drag.pressAt);
    expect(drag.releaseAt).toBeLessThan(p2.end_s);
    // The mouse writes it: the letters come from the press to the release, no bar.
    expect(word.at).toBe(drag.pressAt);
    expect(word.writeUntil).toBe(drag.releaseAt);
    const [x0, y] = drag.path.at(-1)!;
    expect(y).toBeGreaterThan(word.y);
    expect(y - word.y).toBeLessThan(word.size * 0.5);
    expect(x0).toBeLessThan(word.x);
    expect(out.zooms.some((z) => z.ease === "snap" && z.start === drag.releaseAt)).toBe(true);
    expect(drag.x1).toBeGreaterThan(word.x);
    expect(drag.x1).toBeLessThanOrEqual(1080);
  });

  it("sounds follow the picture (17 Dec 2026): a tap per written letter, clicks on press and release, bells with the sparks, nothing too close together", () => {
    const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, choice: { ...p.choice, block: "kinetic" as const } } : p));
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const cues = studioSfxCues(out, 30);
    const drag = out.beats.flatMap((b) => b.els).find((e) => e.kind === "drag");
    if (!drag || drag.kind !== "drag") throw new Error("no drag");
    const at = (kind: string, t: number) => cues.some((c) => c.kind === kind && Math.abs(c.at_s - t) < 0.002);
    expect(at("click", drag.pressAt)).toBe(true);
    expect(at("click", drag.releaseAt)).toBe(true);
    expect(at("sparkle", drag.releaseAt)).toBe(true);
    expect(at("boom", drag.releaseAt)).toBe(true);
    const taps = cues.filter((c) => c.kind === "tick" && c.at_s > drag.pressAt && c.at_s < drag.releaseAt);
    expect(taps.length).toBeGreaterThanOrEqual(3);
    for (const kind of new Set(cues.map((c) => c.kind))) {
      const times = cues.filter((c) => c.kind === kind).map((c) => c.at_s);
      for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(0.05);
    }
    expect(cues.every((c) => c.at_s >= 0 && c.at_s < 30)).toBe(true);
    expect(studioSfxCues({ beats: [], whips: [], washes: [], zooms: [] }, 10)).toEqual([]);
  });

  it("the second phone always plays a feed, and the follow part gets the end wall when it has clips (17 Dec 2026)", () => {
    const parts = layoutParts().map((p) =>
      p.n === 3 ? { ...p, media: ["c1", "c2"] } : p.n === 6 ? { ...p, media: ["c1", "c2", "c3"] } : p,
    );
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const collage = out.beats.flatMap((b) => b.els).find((e) => e.kind === "collage");
    expect(collage && collage.kind === "collage" ? collage.b.feed?.length : 0).toBe(2);
    const last = out.beats.at(-1)!;
    const wall = last.els.find((e) => e.kind === "wall");
    expect(wall && wall.kind === "wall" ? wall.items.length : 0).toBe(3);
    if (wall && wall.kind === "wall") for (const it of wall.items) expect(it.y + it.h / 2).toBeLessThan(1560);
  });

  it("no word on the head and no card on another card, in every block (owner, 17 Dec 2026)", () => {
    const blocks = Object.keys(SHOT) as (keyof typeof SHOT)[];
    for (const face of [FACE_REF, { x: 540, y: 620, size: 420 }, { x: 600, y: 900, size: 300 }]) {
      for (const block of blocks) {
        for (const big of ["TAYYAR", "POHANCHANE", undefined]) {
          const parts = layoutParts().map((p) =>
            p.n === 2 ? { ...p, media: ["c1", "c2", "c3", "c4"], choice: { ...p.choice, block, big, label: "kya baat hai", card: "menu" as const } } : p,
          );
          const beat = layoutStudio({ parts, face, cutout: true, followText: "follow", seed: "v1" }).beats[1]!;
          const head = headBox(face, SHOT[block]);
          for (const el of beat.els) {
            const box = textBox(el);
            if (box && !el.behind) expect(touches(box, head), `${block} ${big} ${el.kind} on the head`).toBe(false);
          }
          const cards = cardBoxes(beat.els).map((c) => c.box);
          for (let i = 0; i < cards.length; i++) for (let j = 0; j < i; j++) expect(touches(cards[i]!, cards[j]!), `${block} ${big} cards ${j} and ${i} overlap`).toBe(false);
        }
      }
    }
  });

  it("a block's cards stay one group, all inside the frame: never one card alone (owner, 18 Dec 2026)", () => {
    for (const face of [FACE_REF, { x: 540, y: 620, size: 420 }, { x: 600, y: 900, size: 300 }, { x: 540, y: 1100, size: 380 }]) {
      for (const block of ["wall", "reels", "photos"] as const) {
        for (const big of ["TAYYAR", "POHANCHANE", undefined]) {
          const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, media: ["c1", "c2", "c3", "c4"], choice: { ...p.choice, block, big, label: "kya baat hai" } } : p));
          const beat = layoutStudio({ parts, face, cutout: true, followText: "follow", seed: "v1" }).beats[1]!;
          for (const el of beat.els) {
            if (el.kind !== "wall" && el.kind !== "reels" && el.kind !== "photos") continue;
            const items = el.items.map((it) => ({ x: it.x, y: it.y, h: "h" in it ? it.h : (el as { h: number }).h, w: "w" in it ? it.w : (el as { w: number }).w }));
            const where = `${block} ${big} face y ${face.y}`;
            for (const it of items) {
              expect(it.y - it.h / 2, `${where} top`).toBeGreaterThanOrEqual(0);
              expect(it.y + it.h / 2, `${where} bottom`).toBeLessThanOrEqual(1920);
              expect(it.x - it.w / 2, `${where} left`).toBeGreaterThanOrEqual(0);
              expect(it.x + it.w / 2, `${where} right`).toBeLessThanOrEqual(1080);
            }
            // The two cards of a row stay side by side (same height within 60 px), the rows keep their gap.
            const rows = [items.slice(0, 2), items.slice(2, 4)].filter((r) => r.length === 2);
            for (const row of rows) expect(Math.abs(row[0]!.y - row[1]!.y), `${where} row apart`).toBeLessThanOrEqual(60);
            if (rows.length === 2) expect(rows[1]![0]!.y - rows[0]![0]!.y, `${where} rows`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("picture cards never cover the big word behind the head (17 Dec 2026)", () => {
    for (const block of ["reels", "wall"] as const) {
      const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, choice: { ...p.choice, block, big: "POHANCHANE" } } : p));
      const beat = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" }).beats[1]!;
      const word = beat.els.find((e) => e.kind === "big");
      expect(word, block).toBeTruthy();
      if (!word || word.kind !== "big") continue;
      const top = word.y - 0.36 * word.size;
      const bottom = word.y + 0.36 * word.size;
      const cards = beat.els.flatMap((e) => (e.kind === "reels" ? e.items.map((i) => ({ y: i.y, h: e.h })) : e.kind === "wall" ? e.items.map((i) => ({ y: i.y, h: i.h })) : []));
      expect(cards.length, block).toBeGreaterThan(0);
      for (const c of cards) expect(c.y + c.h / 2 <= top || c.y - c.h / 2 >= bottom, `${block} card at ${c.y}`).toBe(true);
    }
  });

  it("the wall's typing card never shows a lone filler word", () => {
    const wallText = (label: string | undefined, big: string) => {
      const parts = layoutParts().map((p) => (p.n === 2 ? { ...p, choice: { ...p.choice, block: "wall" as const, label, big } } : p));
      const wall = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" }).beats[1]!.els.find((e) => e.kind === "wall");
      return wall && wall.kind === "wall" ? wall.items.filter((i) => i.text).map((i) => i.text!.join(" ")) : [];
    };
    expect(wallText("ke", "ke")).toEqual([]);
    expect(wallText("ke", "kiraya")).toEqual(["KIRAYA"]);
    expect(wallText("ghar ka kiraya", "kiraya")).toEqual(["GHAR KA KIRAYA"]);
  });

  it("without a cut-out draws nothing behind the head, keeps the speaker full size and turns the phone into side cards", () => {
    const out = layoutStudio({ parts: layoutParts(), face: null, cutout: false, followText: "follow", seed: "v1" });
    for (const beat of out.beats) {
      for (const el of beat.els) {
        expect(["glow", "disc", "ring", "pixelRing"]).not.toContain(el.kind);
        if ("behind" in el) expect(el.behind).toBeFalsy();
      }
    }
    expect(out.shots.every((s) => s.scale === 1)).toBe(true);
    expect(out.beats[2]!.els.some((e) => e.kind === "collage")).toBe(false);
    expect(out.beats[2]!.els.some((e) => e.kind === "reels")).toBe(true);
  });

  it("shows only the part's own clips and script words on its cards", () => {
    const parts = layoutParts();
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const reels = out.beats[1]!.els.find((e) => e.kind === "reels");
    if (reels?.kind !== "reels") throw new Error("no reels");
    expect(reels.items).toHaveLength(4);
    for (const item of reels.items) {
      expect(item.src.startsWith("part-2-")).toBe(true);
      if (item.caption) expect(saidIn(item.caption.replace("*", ""), PARTS[1]!.line)).toBe(true);
    }
  });

  it("adds a second beat from what any script says: people counted, names, a place, a week, the director's card (18 Dec 2026)", () => {
    // Different kinds of scripts (no rule is about one video).
    const lines: { line: string; answer: Parameters<typeof applyStudioRules>[1] extends (infer A)[] | null ? A : never; clips: number }[] = [
      { line: "Mere clinic mein roz teen patients aate hain bukhar ke saath", answer: { n: 1, block: "big_word", big: "patients" }, clips: 0 },
      { line: "Lahore ki Ali aur Sara ne gym khola Lahore mein", answer: { n: 2, block: "kinetic", big: "gym", names: ["Ali", "Sara", "Hamza"], place: "Lahore" }, clips: 0 },
      { line: "dukaan par paanch customers aaye aur hafte mein sale double", answer: { n: 3, block: "photos", big: "customers" }, clips: 1 },
      { line: "apni fees ka hisaab rakhein", answer: { n: 4, block: "kinetic", big: "fees", card: "wallet" }, clips: 0 },
      { line: "Tom Cruise se mile the", answer: { n: 5, block: "big_word", big: "mile", names: ["Brad Pitt"] }, clips: 0 },
    ];
    const parts = lines.map((l, i) => ({ n: i + 1, role: (i === 0 ? "hook" : "point") as "hook" | "point", line: l.line, clips: l.clips }));
    const d = applyStudioRules(parts, lines.map((l) => l.answer));
    // Names and places only when said: "Hamza" and "Brad Pitt" are dropped.
    expect(d.parts[1]).toMatchObject({ names: ["Ali", "Sara"], place: "Lahore" });
    expect(d.parts[4]!.names).toBeUndefined();
    let t = 0;
    const layoutIn: StudioLayoutPart[] = parts.map((p, i) => {
      const w = words(p.line, t);
      const part: StudioLayoutPart = { n: p.n, role: p.role, start_s: t, end_s: t + w.length * 0.4 + 0.2, words: w, choice: d.parts[i]!, media: Array.from({ length: p.clips }, (_, k) => `m-${p.n}-${k}`) };
      t = part.end_s;
      return part;
    });
    const out = layoutStudio({ parts: layoutIn, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const kinds = (i: number) => out.beats[i]!.els.map((e) => e.kind);
    const people = out.beats[0]!.els.find((e) => e.kind === "people");
    expect(people && people.kind === "people" && people.pill).toBe("3 patients");
    expect(kinds(0)).toContain("calendar"); // "roz"
    const names = out.beats[1]!.els.find((e) => e.kind === "names");
    expect(names && names.kind === "names" && names.items.map((x) => x.name)).toEqual(["Ali", "Sara"]);
    const pin = out.beats[1]!.els.find((e) => e.kind === "pin");
    expect(pin && pin.kind === "pin" && pin.text).toBe("LAHORE");
    const shop = out.beats[2]!.els.find((e) => e.kind === "people");
    expect(shop && shop.kind === "people" && shop.pill).toBe("5 customers");
    expect(kinds(2)).toContain("calendar"); // "hafte"
    expect(kinds(3)).toContain("card"); // the wallet card a kinetic block does not show by itself
    expect(kinds(4)).not.toContain("names");
    // The bottom strip shows one at a time, below the captions (y 1640), inside the frame.
    for (const beat of out.beats) {
      const strip = beat.els.filter((e) => e.kind === "people" || e.kind === "pin" || e.kind === "calendar").sort((a, b) => a.at - b.at);
      for (let i = 0; i + 1 < strip.length; i++) expect(strip[i]!.until).toBeLessThanOrEqual(strip[i + 1]!.at);
      for (const el of strip) {
        expect(el.at).toBeGreaterThanOrEqual(beat.start);
        expect(el.at).toBeLessThan(beat.end);
      }
    }
    // A line with nothing of the kind gets none of these.
    const plain = applyStudioRules([{ n: 1, role: "hook", line: "sab se pehle apna kaam samjho", clips: 0 }], [{ n: 1, block: "big_word", big: "kaam" }]);
    const w0 = words("sab se pehle apna kaam samjho", 0);
    const one = layoutStudio({ parts: [{ n: 1, role: "hook", start_s: 0, end_s: 3, words: w0, choice: plain.parts[0]!, media: [] }], face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    expect(one.beats[0]!.els.some((e) => ["people", "pin", "calendar", "names", "card"].includes(e.kind))).toBe(false);
  });

  it("two pictures take turns between side photos and tilted phones; a red helix comes in every video (18 Dec 2026)", () => {
    const parts: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Restaurant kholna asaan nahi hota", clips: 0 },
      { n: 2, role: "point", line: "pehle kitchen ka saman khareedna padta hai", clips: 2 },
      { n: 3, role: "point", line: "phir staff ko training deni hoti hai", clips: 2 },
      { n: 4, role: "point", line: "aur menu ka khana test karna hota hai", clips: 2 },
      { n: 5, role: "point", line: "sab se zaroori cheez hai mehnat", clips: 0 },
      { n: 6, role: "point", line: "aur customers ka bharosa jeetna", clips: 0 },
    ];
    const d = applyStudioRules(parts, null);
    expect(d.parts.slice(1, 4).map((p) => p.block)).toEqual(["photos", "phone", "photos"]);
    // Claude may choose the phones for two pictures without any screen talk.
    expect(applyStudioRules(parts, [{ n: 1, block: "big_word" }, { n: 2, block: "phone" }]).parts[1]!.block).toBe("phone");
    let t = 0;
    const layoutIn: StudioLayoutPart[] = parts.map((p, i) => {
      const w = words(p.line, t);
      const part: StudioLayoutPart = { n: p.n, role: p.role, start_s: t, end_s: t + Math.max(2.6, w.length * 0.4 + 0.2), words: w, choice: d.parts[i]!, media: Array.from({ length: p.clips }, (_, k) => `m-${p.n}-${k}`) };
      t = part.end_s;
      return part;
    });
    const out = layoutStudio({ parts: layoutIn, face: FACE_REF, cutout: true, followText: "follow", seed: "v1" });
    const helixes = out.beats.flatMap((b) => b.els.filter((e) => e.kind === "helix"));
    expect(helixes.length).toBeGreaterThanOrEqual(1);
    const head = headBox(FACE_REF, 1);
    for (const beat of out.beats) {
      for (const el of beat.els) {
        if (el.kind !== "helix") continue;
        // Runs up from well below the chin to above the head (the word), stays clear of the bottom
        // strip, and is gone before the part ends; a pixel ring bursts out behind the speaker with it.
        expect(el.top).toBeLessThan(head.y0);
        expect(el.bottom).toBeGreaterThan(head.y1 + 300);
        expect(el.bottom).toBeLessThanOrEqual(1600);
        expect(el.out).toBeLessThanOrEqual(beat.end);
        expect(beat.els.some((x) => x.kind === "pixelRing" && Math.abs(x.at - el.at) < 0.2)).toBe(true);
      }
    }
    // Reel cards fly round the HEAD only with the cut-out (owner, 18 Dec 2026): the ring's middle is the
    // middle of the head, the back goes behind it above the hair, the front passes under the chin
    // (never the face), the sides clear the face.
    const reels = out.beats.flatMap((b) => b.els).filter((e) => e.kind === "reels");
    for (const r of reels)
      if (r.kind === "reels" && r.orbit) {
        expect(r.orbit.cy).toBeGreaterThan(head.y0);
        expect(r.orbit.cy).toBeLessThan(head.y1);
        expect(r.orbit.cy - r.orbit.ry).toBeLessThan(head.y0);
        expect(r.orbit.cy + r.orbit.ry - r.h * 0.5).toBeGreaterThan(head.y1);
        expect(r.orbit.rx - r.w * 0.5).toBeGreaterThan((head.x1 - head.x0) / 2);
      }
    // Without the cut-out the speaker fills the frame: no helix.
    const flat = layoutStudio({ parts: layoutIn, face: null, cutout: false, followText: "follow", seed: "v1" });
    expect(flat.beats.flatMap((b) => b.els).some((e) => e.kind === "helix")).toBe(false);
  });
});
