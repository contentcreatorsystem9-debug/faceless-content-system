import { describe, expect, it } from "vitest";
import {
  ACCENT_MIN_CONTRAST,
  backgroundFromForm,
  backgroundLook,
  contrast,
  DEFAULT_BACKGROUND,
  GREY_STUDIO,
  parseBackground,
  studioBackgroundSchema,
} from "@/lib/studio-background";
import { templatePlanSchema } from "@/lib/template-edit";

const BRAND = "0f3c2b1a-1111-4222-8333-444455556666";
const json = (v: unknown) => JSON.stringify(v);

describe("Studio Pop backgrounds (owner, 16 Dec 2026)", () => {
  it("reads a saved background; anything broken counts as none", () => {
    expect(parseBackground({ kind: "solid", colour: "#1e2a5a" })).toEqual({ kind: "solid", colour: "#1E2A5A", pattern: "dots", photo: null });
    expect(parseBackground(json({ kind: "pattern", colour: null, pattern: "grid" }))?.pattern).toBe("grid");
    for (const bad of [null, undefined, "", "{", { kind: "space" }, { kind: "solid", colour: "navy" }, { kind: "photo", photo: null }, { kind: "photo", photo: "../secret.jpg" }])
      expect(parseBackground(bad)).toBeNull();
    // A photo has to be one of ours.
    expect(studioBackgroundSchema.safeParse({ kind: "photo", photo: `backgrounds/${BRAND}/abc-1.jpg` }).success).toBe(true);
    expect(studioBackgroundSchema.safeParse({ kind: "photo", photo: `raw/${BRAND}/abc.mp4` }).success).toBe(false);
  });

  it("the save form: empty = the template's own; a photo only from the brand's own folder; a photo path never sticks to other kinds", () => {
    expect(backgroundFromForm(null, BRAND)).toBeNull();
    expect(backgroundFromForm("", BRAND)).toBeNull();
    expect(backgroundFromForm("not json", BRAND)).toBe("bad");
    expect(backgroundFromForm(json({ kind: "photo", photo: `backgrounds/${BRAND}/a.png` }), BRAND)).toMatchObject({ kind: "photo" });
    expect(backgroundFromForm(json({ kind: "photo", photo: "backgrounds/someone-else/a.png" }), BRAND)).toBe("bad");
    expect(backgroundFromForm(json({ kind: "blur", photo: "backgrounds/someone-else/a.png" }), BRAND)).toEqual({ kind: "blur", colour: null, pattern: "dots", photo: null });
  });

  it("no choice = the soft grey studio with dark text (the look before backgrounds existed)", () => {
    for (const bg of [null, undefined, DEFAULT_BACKGROUND]) {
      const look = backgroundLook(bg, "#F0213F");
      expect(look.kind).toBe("studio");
      expect(look.stops).toEqual([GREY_STUDIO.centre, GREY_STUDIO.mid, GREY_STUDIO.edge]);
      expect(look.lightText).toBe(false);
      expect(look.accent).toBe("#F0213F");
    }
  });

  it("text turns light on dark colours and on every picture, dark on light colours", () => {
    expect(backgroundLook({ ...DEFAULT_BACKGROUND, kind: "solid", colour: "#16161A" }, "#F0213F").lightText).toBe(true);
    expect(backgroundLook({ ...DEFAULT_BACKGROUND, kind: "solid", colour: "#F6D7C3" }, "#F0213F").lightText).toBe(false);
    expect(backgroundLook({ ...DEFAULT_BACKGROUND, kind: "studio", colour: "#1E2A5A" }, "#F0213F").lightText).toBe(true);
    for (const kind of ["blur", "room"] as const) {
      const look = backgroundLook({ ...DEFAULT_BACKGROUND, kind }, "#F0213F");
      expect(look).toMatchObject({ lightText: true, floor: null, accent: "#F0213F" });
    }
    const photo = backgroundLook({ ...DEFAULT_BACKGROUND, kind: "photo", photo: `backgrounds/${BRAND}/a.jpg` }, "#F0213F");
    expect(photo.photo).toBe(`backgrounds/${BRAND}/a.jpg`);
  });

  it("a brand colour that vanishes into the background is made paler or deeper, whichever stands out more (also on the white pills)", () => {
    // Red brand on its own red gradient, and on teal (both mid colours).
    for (const [kind, colour] of [["gradient", null], ["solid", "#0E7C7B"], ["pattern", "#F0213F"]] as const) {
      const look = backgroundLook({ ...DEFAULT_BACKGROUND, kind, colour }, "#F0213F");
      expect(look.accent).not.toBe("#F0213F");
      expect(contrast(look.accent, look.base)).toBeGreaterThan(contrast("#F0213F", look.base));
      expect(contrast(look.accent, look.base)).toBeGreaterThanOrEqual(ACCENT_MIN_CONTRAST);
      // Highlighted words sit on white caption pills too: still easy to read there.
      expect(contrast(look.accent, "#ffffff")).toBeGreaterThanOrEqual(3);
    }
    // Enough contrast already: the brand colour is used as it is.
    expect(backgroundLook({ ...DEFAULT_BACKGROUND, kind: "solid", colour: "#F3EEE4" }, "#F0213F").accent).toBe("#F0213F");
  });

  it("the saved edit plan keeps the background (re-edits stay on it)", () => {
    const plan = { template: "studio_pop", parts: [{ n: 1, role: "hook", start_s: 0, end_s: 2, line: "hi", search: null, backup: null, media: null }] };
    expect(templatePlanSchema.parse({ ...plan, background: { kind: "moving", colour: "#0E7C7B" } }).background).toMatchObject({ kind: "moving", colour: "#0E7C7B" });
    expect(templatePlanSchema.parse(plan).background).toBeUndefined();
    expect(templatePlanSchema.safeParse({ ...plan, background: { kind: "neon" } }).success).toBe(false);
  });
});
