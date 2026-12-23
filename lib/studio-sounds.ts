import type { SfxCue, SfxKind } from "@/lib/sfx";
import type { StudioLayout } from "@/lib/studio-layout";
import { CARD_TYPE_STEP_S, STUDIO_END } from "@/lib/studio-blocks";

// Studio Pop's sounds (17 Dec 2026, owner: "the brown-chair reel has sounds: mouse clicks and the
// others"). The reel's sound track has a rising tone at the start, a deep hit when a big word
// lands, a whoosh on every fast camera move, a click for every mouse press, soft key taps as words
// and letters appear, bells with the sparks and short whooshes as cards fly in. Everything here is
// read from what the layout draws, so a sound is never heard without its picture. Pure.

/** Two sounds of one kind closer than this blur into noise; the first one is kept. */
const MIN_GAP: Record<SfxKind, number> = {
  boom: 1.0,
  whoosh: 0.35,
  riser: 5,
  click: 0.08,
  tick: 0.06,
  sparkle: 0.6,
  pop: 0.25,
  swipe: 0.15,
};

/** The first second has no big sounds (owner, 18 Dec 2026: no "whoop" as the video starts). */
const QUIET_START_S = 1;

/** Most taps in one video (a long video would otherwise patter all the way through). */
const MAX_TICKS = 140;

/** The sounds of Studio Pop's end card (see STUDIO_END): the circle's pop, the cards' swipe, the click. */
export function studioEndCardCues(startS: number, hasCards: boolean): SfxCue[] {
  const at = (s: number) => Math.round((startS + s) * 1000) / 1000;
  return [
    { at_s: at(STUDIO_END.circle), kind: "pop" as SfxKind },
    ...(hasCards ? [{ at_s: at(STUDIO_END.cards), kind: "swipe" as SfxKind }] : []),
    { at_s: at(STUDIO_END.click), kind: "click" as SfxKind },
  ];
}

export function studioSfxCues(layout: Pick<StudioLayout, "beats" | "whips" | "washes" | "zooms"> & Partial<Pick<StudioLayout, "cuts">>, durationS: number): SfxCue[] {
  const raw: SfxCue[] = [];
  const add = (kind: SfxKind, at_s: number) => {
    if (kind === "riser" || ((kind === "boom" || kind === "whoosh") && at_s < QUIET_START_S)) return;
    if (Number.isFinite(at_s) && at_s >= 0 && at_s < durationS) raw.push({ at_s: Math.round(at_s * 1000) / 1000, kind });
  };
  // The whoosh is 0.4 s and loudest in its middle: start it just before the cut.
  for (const w of [...layout.whips, ...layout.washes]) add("whoosh", Math.max(0, w - 0.2));
  // The other cuts (lib/studio-looks.ts): a swipe for the sweeps, a click for the glitch.
  for (const c of layout.cuts ?? []) add(c.kind === "glitch" ? "click" : c.kind === "leak" ? "whoosh" : "swipe", Math.max(0, c.at - 0.15));
  for (const z of layout.zooms) if (z.ease === "snap") add("boom", z.start);
  const els = layout.beats.flatMap((b) => b.els);
  // No rising "whoop" when the video starts (owner, 18 Dec 2026); nor a boom or whoosh in its first second.
  for (const el of els) {
    switch (el.kind) {
      case "pointer":
        el.clicks.forEach((c) => add("click", c));
        break;
      case "drag":
        add("click", el.pressAt);
        add("click", el.releaseAt);
        add("sparkle", el.releaseAt);
        break;
      case "follow":
        add("click", el.clickAt);
        break;
      case "retro": {
        // Written by the mouse: one tap a letter, as each appears (same timing as the picture).
        const letters = [...el.text].filter((ch) => ch !== " ").length;
        if (el.writeUntil !== undefined) {
          for (let i = 0; i < letters; i++) add("tick", el.at + (el.writeUntil - el.at) * unsmooth((i + 0.35) / letters));
        } else add("boom", el.at);
        break;
      }
      case "label":
        (el.times ?? []).forEach((at) => add("tick", Math.max(el.at, at)));
        break;
      case "kinetic":
        el.words.forEach((w) => add("tick", w.at));
        break;
      case "big":
        add("boom", el.at);
        break;
      case "card":
        add("pop", el.at);
        // The word typed under it after the click: one tap a letter (same timing as the picture).
        if (el.text && el.tick !== undefined) [...el.text].forEach((_, i) => add("tick", el.tick! + i * CARD_TYPE_STEP_S));
        break;
      case "button":
      case "icon":
      case "sticker":
      case "people":
      case "pin":
      case "calendar":
      case "alert":
      case "stack":
        add("pop", el.at);
        break;
      case "helix":
        add("whoosh", el.at);
        break;
      case "names":
        el.items.forEach((it) => add("whoosh", it.at));
        break;
      case "photos":
      case "framed":
      case "polaroid":
        el.items.forEach((it) => add("swipe", it.at));
        break;
      // Black Studio's pieces: a hit for the strong word across the body, a pop for the tags.
      case "chest":
        add("boom", el.mainAt);
        break;
      case "mobile":
        add("swipe", el.at);
        break;
      case "full":
        add("whoosh", el.at);
        add("swipe", el.out - 0.2);
        break;
      case "tag":
        add("pop", el.at);
        break;
      case "wall":
        el.items.forEach((it) => add("swipe", it.at));
        break;
      case "reels":
        el.items.forEach((it) => add("swipe", it.at));
        break;
      case "collage":
        add("swipe", el.at);
        add("swipe", el.nextAt);
        break;
      default:
        break;
    }
  }
  raw.sort((a, b) => a.at_s - b.at_s);
  const last: Partial<Record<SfxKind, number>> = {};
  const kept: SfxCue[] = [];
  let ticks = 0;
  for (const cue of raw) {
    const before = last[cue.kind];
    if (before !== undefined && cue.at_s - before < MIN_GAP[cue.kind]) continue;
    // A tap right on a click is not heard anyway.
    if (cue.kind === "tick" && kept.some((k) => k.kind === "click" && Math.abs(k.at_s - cue.at_s) < 0.05)) continue;
    if (cue.kind === "tick" && ++ticks > MAX_TICKS) continue;
    last[cue.kind] = cue.at_s;
    kept.push(cue);
  }
  return kept;
}

/** The same inverse ease the picture uses to time the written letters (remotion/studio/StudioReel.tsx). */
function unsmooth(y: number): number {
  const v = Math.max(0, Math.min(1, y));
  return 0.5 - Math.sin(Math.asin(1 - 2 * v) / 3);
}
