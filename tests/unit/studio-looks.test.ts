import { describe, expect, it } from "vitest";
import { applyStudioRules, type StudioPartInput } from "@/lib/studio-director";
import { bigWordBox, eventTimes, hairBox, headBox, hiddenByHead, layoutStudio, MAX_HIDDEN_WORD, MAX_QUIET_S, SHOT, textBox, thinSize, type StudioLayoutPart } from "@/lib/studio-layout";
import { CLOCK_CARD_SCALE, CLOCK_GAP, clockCircle } from "@/lib/studio-blocks";
import { CARD_LOOKS, CLASSIC_LOOKS, FONT_LOOKS, guessMood, ROUND_CARDS, roundCards, paceOf, pickLooks, readLooks, STUDIO_MOODS, studioLooksSchema, type StudioLooks } from "@/lib/studio-looks";
import { studioSfxCues } from "@/lib/studio-sounds";
import { FACE_REF } from "@/lib/templates";

// Five different people's scripts (not only Sir's): each must come out full, whatever looks it gets.
const SCRIPTS: Record<string, StudioPartInput[]> = {
  doctor: [
    { n: 1, role: "hook", line: "Sardiyon mein bachon ko bukhar kyun hota hai", clips: 0 },
    { n: 2, role: "point", line: "Thanda paani aur kam neend sab se bari wajah hai", clips: 3 },
    { n: 3, role: "point", line: "Doodh mein haldi dalein aur garam rakhein", clips: 2 },
    { n: 4, role: "point", line: "Agar 3 din bukhar rahe to fauran check karwayen", clips: 1 },
    { n: 5, role: "cta", line: "Follow karein aur sehat mand rahein", clips: 0 },
  ],
  estate: [
    { n: 1, role: "hook", line: "Lahore mein ghar lene se pehle ye suno", clips: 0 },
    { n: 2, role: "point", line: "Offer pe booking aaj hi karo price kal barh jaye gi", clips: 4 },
    { n: 3, role: "point", line: "DHA mein 10 marla ka plot abhi bhi sasta hai", clips: 2 },
    { n: 4, role: "cta", line: "DM karo aur follow karo", clips: 0 },
  ],
  chef: [
    { n: 1, role: "hook", line: "Ek din meri ammi ne mujhe ye biryani sikhayi thi", clips: 0 },
    { n: 2, role: "point", line: "Phir jab maine pehli baar banayi to sab jal gaya", clips: 3 },
    { n: 3, role: "point", line: "Lekin unhon ne kaha dil se banao", clips: 0 },
    { n: 4, role: "point", line: "Aaj wohi biryani hazaron log khate hain", clips: 2 },
    { n: 5, role: "cta", line: "Follow kar lo recipe ke liye", clips: 0 },
  ],
  coach: [
    { n: 1, role: "hook", line: "Teen kaam roz karo", clips: 0 },
    { n: 2, role: "point", line: "Subah paani piyo", clips: 0 },
    { n: 3, role: "point", line: "Dus hazaar qadam chalo", clips: 1 },
    { n: 4, role: "cta", line: "Follow karo", clips: 0 },
  ],
  lawyer: [
    { n: 1, role: "hook", line: "Kiraye ka agreement sign karne se pehle ye teen cheezein dekho", clips: 0 },
    { n: 2, role: "point", line: "Pehli cheez advance ki raqam aur wapsi ki shart likhi ho", clips: 0 },
    { n: 3, role: "point", line: "Doosri cheez kiraya har saal kitna barhega ye document mein ho", clips: 2 },
    { n: 4, role: "point", line: "Teesri cheez notice period kam az kam ek mahina ho", clips: 3 },
    { n: 5, role: "cta", line: "Aise hi tips ke liye follow karein", clips: 0 },
  ],
};

/** Speech at a given pace (seconds per word), parts one after another. */
function partsFor(script: StudioPartInput[], step = 0.4): StudioLayoutPart[] {
  const d = applyStudioRules(script, null);
  let t = 0;
  return script.map((p, i) => {
    const w = p.line.split(" ").map((text, k) => ({ text, start_s: t + k * step, end_s: t + k * step + step * 0.85 }));
    const part: StudioLayoutPart = {
      n: p.n,
      role: p.role,
      start_s: t,
      end_s: t + w.length * step + 0.2,
      words: w,
      choice: d.parts[i]!,
      media: Array.from({ length: p.clips }, (_, k) => `part-${p.n}-${k}`),
    };
    t = part.end_s;
    return part;
  });
}

describe("studio looks", () => {
  it("reads the script's mood from its words", () => {
    expect(guessMood(SCRIPTS.estate!.map((p) => p.line))).toBe("sales");
    expect(guessMood(SCRIPTS.chef!.map((p) => p.line))).toBe("story");
    expect(guessMood(SCRIPTS.coach!.map((p) => p.line))).toBe("tips");
    expect(guessMood(["Maa ka pyar aur dil ka dard", "zindagi mein umeed rakho"])).toBe("emotional");
    // The director saves the mood with its blocks.
    expect(applyStudioRules(SCRIPTS.estate!, null).mood).toBe("sales");
  });

  it("knows a slow, normal and fast speaker", () => {
    const talk = (wps: number) => Array.from({ length: 30 }, (_, i) => ({ start_s: i / wps, end_s: i / wps + 0.8 / wps }));
    expect(paceOf(talk(1.6))).toBe("slow");
    expect(paceOf(talk(2.6))).toBe("normal");
    expect(paceOf(talk(3.6))).toBe("fast");
    expect(paceOf([])).toBe("normal");
  });

  it("the same video always gets the same looks (a re-edit keeps them)", () => {
    const a = pickLooks({ seed: "video-1", mood: "tips", pace: "normal", recent: [], cutout: true });
    expect(pickLooks({ seed: "video-1", mood: "tips", pace: "normal", recent: [], cutout: true })).toEqual(a);
    expect(studioLooksSchema.parse(a)).toEqual(a);
  });

  it("a brand's next videos look different from its last ones (memory of the last five)", () => {
    for (const mood of STUDIO_MOODS) {
      const made: StudioLooks[] = [];
      for (let i = 0; i < 6; i++) made.unshift(pickLooks({ seed: `brand-video-${i}`, mood, pace: "normal", recent: made, cutout: true }));
      for (let i = 0; i < made.length - 1; i++) {
        const [now, before] = [made[i]!, made[i + 1]!];
        // The main pieces never repeat the video just before (the cards are the owner's one choice).
        expect(now.helix, `${mood} helix`).not.toBe(before.helix);
        expect(now.camera, `${mood} camera`).not.toBe(before.camera);
      }
      // Over six videos at least three different helixes are used (the cards are always the owner's clock circle).
      expect(new Set(made.map((l) => l.cards))).toEqual(new Set(["clock"]));
      expect(new Set(made.map((l) => l.helix)).size).toBeGreaterThanOrEqual(3);
    }
  });

  it("cards are always round, the camera never needs a missing cut-out, and every pick is full (2 word looks, 3 cuts)", () => {
    for (let i = 0; i < 40; i++) {
      for (const mood of STUDIO_MOODS) {
        const l = pickLooks({ seed: `s${i}`, mood, pace: (["slow", "normal", "fast"] as const)[i % 3]!, recent: [], cutout: false });
        expect(ROUND_CARDS).toContain(l.cards);
        expect(["drift", "focus"]).not.toContain(l.camera);
        expect(l.words).toHaveLength(2);
        expect(l.cuts).toHaveLength(3);
        expect(CARD_LOOKS).toContain(l.cards);
      }
    }
  });

  it("skips saved looks it cannot read", () => {
    expect(readLooks([CLASSIC_LOOKS, null, { cards: "nope" }, 7])).toEqual([CLASSIC_LOOKS]);
  });
});

describe("studio looks in the layout: different, never simpler", () => {
  it("every person's video stays full whatever the looks: same blocks, nothing quiet for long, sounds on every cut", () => {
    for (const [who, script] of Object.entries(SCRIPTS)) {
      for (const step of [0.3, 0.4, 0.55]) {
        const parts = partsFor(script, step);
        const classic = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: who });
        for (let v = 0; v < 6; v++) {
          for (const cutout of [true, false]) {
            const looks = pickLooks({ seed: `${who}-${v}`, mood: guessMood(script.map((p) => p.line)), pace: "normal", recent: [], cutout });
            const out = layoutStudio({ parts, face: cutout ? FACE_REF : null, cutout, followText: "follow", seed: `${who}-${v}`, looks });
            // Same parts, and no part has fewer things in it than the classic look.
            expect(out.beats).toHaveLength(classic.beats.length);
            if (cutout) {
              out.beats.forEach((b, i) => {
                expect(eventTimes(b.els).length, `${who} part ${i + 1}`).toBeGreaterThanOrEqual(eventTimes(classic.beats[i]!.els).length - 1);
              });
            }
            // Something new at least every MAX_QUIET_S (the filler pops in where a part runs long).
            expect(out.busy.longest_gap_s, `${who} ${step}s/word`).toBeLessThanOrEqual(MAX_QUIET_S + 0.01);
            // Every cut between parts is drawn: a whip, a wash or one of the other cut looks.
            expect(out.whips.length + out.washes.length + out.cuts!.length, who).toBeGreaterThanOrEqual(parts.length - 1);
            // Every big word lands in one of this video's two ways; reel cards come this video's way.
            for (const el of out.beats.flatMap((b) => b.els)) {
              if (el.kind === "big") expect(looks.words).toContain(el.entry);
              if (el.kind === "reels") expect(el.motion, who).toBe(el.orbit ? looks.cards : "spin");
              if (el.kind === "helix") expect(el.style).toBe(looks.helix);
            }
            // The cuts have their sounds.
            const cues = studioSfxCues(out, parts.at(-1)!.end_s + 2);
            for (const c of out.cuts ?? []) if (c.at >= 1) expect(cues.some((q) => Math.abs(q.at_s - (c.at - 0.15)) < 0.01)).toBe(true);
            expect(out.camera).toBe(looks.camera);
            expect(out.texture).toBe(looks.texture);
          }
        }
      }
    }
  });

  it("a helix runs in every video with the cut-out (owner, 18 Dec 2026), in its look", () => {
    for (const [who, script] of Object.entries(SCRIPTS)) {
      const parts = partsFor(script);
      for (let v = 0; v < 5; v++) {
        const looks = pickLooks({ seed: `${who}-${v}`, mood: "tips", pace: "normal", recent: [], cutout: true });
        const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: `${who}-${v}`, looks });
        const helix = out.beats.flatMap((b) => b.els).filter((e) => e.kind === "helix");
        expect(helix.length, who).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("filler pieces sit beside the head, never on it", () => {
    const parts = partsFor(SCRIPTS.lawyer!, 0.6);
    const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "slow", looks: { ...CLASSIC_LOOKS, pace: "slow" } });
    expect(out.busy.filled).toBeGreaterThan(0);
    for (const el of out.beats.flatMap((b) => b.els)) {
      // The filler's pixel bursts (seed "-q…") and its buttons sit well to the side of the head.
      if (el.kind === "pixels" && el.seed.includes("-q")) expect(Math.abs(el.x - FACE_REF.x)).toBeGreaterThan(150);
    }
  });
});

describe("the thin line fits the frame", () => {
  it("a long line gets smaller letters so it ends inside 1080 px; a short one keeps its size", () => {
    const long = "Assalam alaikum friends Agar";
    expect(150 + long.length * 0.56 * thinSize(long, 150, 64)).toBeLessThanOrEqual(1040);
    expect(thinSize("Ye kahani", 150, 64)).toBe(64);
    for (const [who, script] of Object.entries(SCRIPTS)) {
      const out = layoutStudio({ parts: partsFor(script), face: FACE_REF, cutout: true, followText: "follow", seed: who });
      for (const el of out.beats.flatMap((b) => b.els)) {
        if (el.kind === "label" && el.style === "thin") expect(el.x + el.text.length * 0.56 * (el.size ?? 64), `${who}: ${el.text}`).toBeLessThanOrEqual(1041);
      }
    }
  });
});

describe("big words stay readable on any face", () => {
  it("a close, high face (the doctor clip) never hides most of a big word; it goes above the head", () => {
    for (const fonts of FONT_LOOKS) {
      for (const face of [FACE_REF, { x: 560, y: 520, size: 470 }, { x: 600, y: 600, size: 520 }, { x: 520, y: 800, size: 330 }]) {
        for (const [who, script] of Object.entries(SCRIPTS)) {
          const parts = partsFor(script);
          const looks = { ...CLASSIC_LOOKS, fonts };
          const out = layoutStudio({ parts, face, cutout: true, followText: "follow", seed: who, looks });
          out.beats.forEach((b, i) => {
            const head = headBox(face, SHOT[parts[i]!.choice.block]);
            for (const el of b.els) {
              if (el.kind !== "big" || !el.behind) continue;
              expect(hiddenByHead(bigWordBox(el, fonts), hairBox(head)), `${fonts} ${who} ${el.text}`).toBeLessThanOrEqual(MAX_HIDDEN_WORD);
            }
            // A big word moved in front never sits on the face, nor on a thin line.
            for (const el of b.els) {
              if (el.kind !== "big" || el.behind) continue;
              const box = bigWordBox(el, fonts);
              const face = { ...head, y0: head.y0 + (head.y1 - head.y0) * 0.3 };
              expect(hiddenByHead(box, face), `${fonts} ${who} ${el.text} on the face`).toBeLessThan(0.05);
              for (const l of b.els) {
                if (l.kind !== "label" || l.behind || l.at > el.at + 3) continue;
                const lb = textBox(l)!;
                expect(lb.y1 <= box.y0 || lb.y0 >= box.y1 || lb.x1 <= box.x0 || lb.x0 >= box.x1, `${fonts} ${who} ${el.text} vs ${l.text}`).toBe(true);
              }
            }
          });
        }
      }
    }
  });
});

describe("3–4 cards always go round the head (owner's rule)", () => {
  it("every pick, every mood, every pace, with or without memory: a round look", () => {
    const made: StudioLooks[] = [];
    for (let i = 0; i < 60; i++) {
      const mood = STUDIO_MOODS[i % 4]!;
      const l = pickLooks({ seed: `v${i}`, mood, pace: (["slow", "normal", "fast"] as const)[i % 3]!, recent: made.slice().reverse(), cutout: true });
      expect(ROUND_CARDS, `${mood} ${i}`).toContain(l.cards);
      made.push(l);
    }
    // The owner chose one way for them (18 Dec 2026, "C5"): the clock circle, in every video.
    expect(new Set(made.map((l) => l.cards))).toEqual(new Set(["clock"]));
  });

  it("a video saved with an older look (orbit, wheel, halo, spiral, edges, stack, fan) is drawn with the clock circle", () => {
    for (const old of CARD_LOOKS) expect(roundCards(old)).toBe("clock");
    const out = layoutStudio({ parts: partsFor(SCRIPTS.estate!), face: FACE_REF, cutout: true, followText: "follow", seed: "old", looks: { ...CLASSIC_LOOKS, cards: "stack" } });
    const reels = out.beats.flatMap((b) => b.els).filter((e) => e.kind === "reels");
    expect(reels.length).toBeGreaterThan(0);
    for (const r of reels) if (r.kind === "reels") expect(r.motion).toBe("clock");
  });

  it("the clock circle goes round the head with or without the cut-out, the four together", () => {
    for (const cutout of [true, false]) {
      const out = layoutStudio({ parts: partsFor(SCRIPTS.estate!), face: FACE_REF, cutout, followText: "follow", seed: "clock" });
      const reels = out.beats.flatMap((b) => b.els).filter((e) => e.kind === "reels");
      for (const r of reels) {
        if (r.kind !== "reels") continue;
        expect(r.orbit, `cutout ${cutout}`).toBeDefined();
        expect(r.motion).toBe("clock");
        const starts = r.items.map((it) => it.at);
        expect(Math.max(...starts) - Math.min(...starts)).toBeLessThanOrEqual(0.3);
        expect(new Set(r.items.map((it) => it.dir))).toEqual(new Set([1]));
        // They STOP on the circle round the head (owner: "gol ghoom kar wahi pe ruk jayein"): two above
        // the head's middle, two below, left and right of it, never slid down to the bottom.
        const ring = r.orbit!;
        const circle = clockCircle(ring);
        if (r.items.length === 4) {
          expect(r.items.filter((it) => it.y < ring.cy)).toHaveLength(2);
          expect(r.items.filter((it) => it.y > ring.cy)).toHaveLength(2);
        }
        for (const it of r.items) {
          const reach = it.y < ring.cy ? circle.rUp : circle.rDown;
          const onIt = Math.hypot((it.x - ring.cx) / circle.r, (it.y - ring.cy) / reach);
          expect(onIt, `cutout ${cutout}`).toBeGreaterThan(0.8);
          expect(onIt).toBeLessThan(1.05);
          expect(Math.abs(it.x - ring.cx)).toBeGreaterThan(200);
          // Close beside the head, never on it (owner, 19 Dec 2026: "head ke thore paas"), and straight.
          const gap = Math.abs(it.x - ring.cx) - (250 * CLOCK_CARD_SCALE) / 2 - ring.hw!;
          if (r.items.length === 4) {
            expect(gap).toBeGreaterThanOrEqual(CLOCK_GAP - 2);
            expect(gap).toBeLessThanOrEqual(CLOCK_GAP + 2);
          }
          expect(it.tilt).toBe(0);
        }
        // Not fast: up to 2.4 s a round, never under 1.6 s.
        for (const it of r.items) {
          expect(it.fly).toBeGreaterThanOrEqual(1.6);
          expect(it.fly).toBeLessThanOrEqual(2.4);
        }
      }
    }
  });
});

describe("a line about a phone always shows the phone (owner, 18 Dec 2026)", () => {
  const script: StudioPartInput[] = [
    { n: 1, role: "hook", line: "Raat ko neend kyun nahi aati", clips: 0 },
    { n: 2, role: "point", line: "Sone se pehle mobile chalana band karein", clips: 0 },
    { n: 3, role: "point", line: "Instagram reels scroll karna dimagh thaka deta hai", clips: 1 },
    { n: 4, role: "point", line: "Doodh garam karke piyen", clips: 2 },
    { n: 5, role: "cta", line: "Follow karein", clips: 0 },
  ];

  it("phone even with no clip or one clip; never twice in a row; not on the hook or the follow", () => {
    const d = applyStudioRules(script, null);
    expect(d.parts[1]!.block).toBe("phone");
    expect(d.parts[2]!.block).not.toBe("phone"); // the part before already had it
    expect(d.parts[0]!.block).not.toBe("phone");
    expect(d.parts[4]!.block).toBe("follow");
    // Claude's other choice is replaced for a phone line.
    const asked = applyStudioRules(script, script.map((p) => ({ n: p.n, block: "kinetic" as const })));
    expect(asked.parts[1]!.block).toBe("phone");
  });

  it("with no clips the phone feed scrolls drawn posts with the line's words; without the cut-out no empty phone", () => {
    const parts = partsFor(script);
    const beat = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "p" }).beats[1]!;
    const phone = beat.els.find((e) => e.kind === "collage");
    expect(phone).toBeTruthy();
    if (phone?.kind === "collage") {
      const srcs = [phone.a.src, phone.b.src, ...(phone.b.feed ?? [])];
      expect(srcs.every((s) => s.startsWith("design:"))).toBe(true);
      expect(phone.b.feed?.length ?? 0).toBeGreaterThanOrEqual(2);
    }
    const flat = layoutStudio({ parts, face: FACE_REF, cutout: false, followText: "follow", seed: "p" }).beats[1]!;
    expect(flat.els.some((e) => e.kind === "collage" || e.kind === "photos")).toBe(false);
  });
});

describe("the search bar sometimes, by what is said (owner, 18 Dec 2026)", () => {
  it("a question line without pictures gets it, once a video; a line with pictures keeps its pictures", () => {
    const script: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Paise kaise bachayein", clips: 0 },
      { n: 2, role: "point", line: "Sab se best tareeqa kaunsa hai", clips: 0 },
      { n: 3, role: "point", line: "Kitna kharch karna chahiye har mahine", clips: 0 },
      { n: 4, role: "point", line: "Kahan invest karein ye dekho", clips: 3 },
      { n: 5, role: "cta", line: "Follow karo", clips: 0 },
    ];
    const d = applyStudioRules(script, null);
    expect(d.parts[0]!.block).not.toBe("search_bar");
    expect(d.parts[1]!.block).toBe("search_bar");
    expect(d.parts[2]!.block).not.toBe("search_bar");
    expect(d.parts[3]!.block).not.toBe("search_bar");
    expect(d.parts.filter((p) => p.block === "search_bar")).toHaveLength(1);
  });

  it("a plain line never gets it", () => {
    const d = applyStudioRules([{ n: 1, role: "hook", line: "Ye kahani hai", clips: 0 }, { n: 2, role: "point", line: "Do doston ke paas paise nahi the", clips: 0 }, { n: 3, role: "cta", line: "Follow karo", clips: 0 }], null);
    expect(d.parts.some((p) => p.block === "search_bar")).toBe(false);
  });
});

describe("small animated icons for the things said (owner, 18 Dec 2026)", () => {
  it("a said word brings its icon when it is said, at most 2 a part, never on the head", async () => {
    const { iconForWord } = await import("@/lib/studio-layout");
    expect(iconForWord("waqt")).toBe("clock");
    expect(iconForWord("Paise,")).toBe("coin");
    expect(iconForWord("mobile")).toBe("phone");
    expect(iconForWord("kahani")).toBeUndefined();
    let total = 0;
    for (const [name, script] of Object.entries(SCRIPTS)) {
      const parts = partsFor(script);
      const out = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: name });
      const head = headBox(FACE_REF, 1);
      out.beats.forEach((beat, i) => {
        const icons = beat.els.filter((e) => e.kind === "icon");
        total += icons.length;
        expect(icons.length).toBeLessThanOrEqual(2);
        for (const ic of icons) {
          if (ic.kind !== "icon") continue;
          const said = parts[i]!.words.find((w) => iconForWord(w.text) === ic.icon);
          expect(said).toBeTruthy();
          expect(ic.at).toBeGreaterThanOrEqual(parts[i]!.start_s);
          const box = { x0: ic.x - 50, y0: ic.y - 50, x1: ic.x + 50, y1: ic.y + 50 };
          expect(hiddenByHead(box, head)).toBeLessThan(0.05);
        }
      });
    }
    expect(total).toBeGreaterThanOrEqual(5);
  });
});

describe("the mouse clicks the card and its word is typed (owner, 18 Dec 2026)", () => {
  it("every cards block: a pointer clicks when the card ticks, then a word of the line is typed with a tap a letter", async () => {
    const { studioSfxCues: cues } = await import("@/lib/studio-sounds");
    const script: StudioPartInput[] = [
      { n: 1, role: "hook", line: "Kamyab log subah kya karte hain", clips: 0 },
      { n: 2, role: "point", line: "Teen cheezein yaad rakhein paani neend aur menu plan", clips: 0 },
      { n: 3, role: "cta", line: "Follow karo", clips: 0 },
    ];
    let seen = 0;
    for (const s of [...Object.values(SCRIPTS), script]) {
      const parts = partsFor(s);
      const layout = layoutStudio({ parts, face: FACE_REF, cutout: true, followText: "follow", seed: "m" });
      layout.beats.forEach((beat, i) => {
        if (parts[i]!.choice.block !== "cards") return;
        const card = beat.els.find((e) => e.kind === "card" && e.text);
        if (card?.kind !== "card") throw new Error("no typed card");
        seen++;
        expect(saidWord(card.text!, s[i]!.line)).toBe(true);
        const pointer = beat.els.find((e) => e.kind === "pointer" && e.clicks.includes(card.tick!));
        expect(pointer).toBeTruthy();
        const taps = cues(layout, parts[parts.length - 1]!.end_s + 2).filter((c) => c.kind === "tick" && c.at_s >= card.tick! - 0.01 && c.at_s <= card.tick! + card.text!.length * 0.07 + 0.01);
        expect(taps.length).toBeGreaterThan(0);
      });
    }
    expect(seen).toBeGreaterThan(0);
  });
});

function saidWord(word: string, line: string): boolean {
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return line.split(/\s+/).some((w) => norm(w) === norm(word));
}
