import { describe, expect, it } from "vitest";
import { CAPTION_STYLES } from "@/lib/captions";
import { NICHE_PRESETS } from "@/lib/brand-input";
import { editJobFor } from "@/lib/qa/pipeline";
import {
  DEFAULT_STYLE_KIT,
  kitForBrand,
  kitNameForBrand,
  KIT_SCENES,
  layoutForFormat,
  NICHE_STYLE_KIT,
  planScenes,
  STYLE_KIT_NAMES,
  STYLE_KITS,
  type Beat,
} from "@/lib/style-kits";

describe("style kits: niche → kit, admin choice wins", () => {
  it("every onboarding niche has a kit, and every kit is valid", () => {
    for (const { value } of NICHE_PRESETS) expect(STYLE_KIT_NAMES).toContain(NICHE_STYLE_KIT[value]);
    for (const name of STYLE_KIT_NAMES) {
      const kit = STYLE_KITS[name];
      expect(CAPTION_STYLES[kit.caption_style]).toBeDefined();
      for (const c of [kit.highlight, kit.panel, kit.panel_text]) expect(c).toMatch(/^#[0-9A-F]{6}$/);
      expect(kit.headline_font.file).toMatch(/^[A-Za-z-]+\.ttf$/);
    }
  });

  it("lawyers are professional, doctors trust, coaches energetic, real estate premium", () => {
    expect(kitNameForBrand({ niche: "lawyer" })).toBe("professional");
    expect(kitNameForBrand({ niche: "doctor" })).toBe("trust");
    expect(kitNameForBrand({ niche: "coach" })).toBe("energetic");
    expect(kitNameForBrand({ niche: "real_estate" })).toBe("premium");
  });

  it("the admin's choice wins; an unknown niche or choice falls back safely", () => {
    expect(kitNameForBrand({ niche: "lawyer", style_kit: "energetic" })).toBe("energetic");
    expect(kitNameForBrand({ niche: "lawyer", style_kit: "neon" })).toBe("professional");
    expect(kitNameForBrand({ niche: "astronaut" })).toBe(DEFAULT_STYLE_KIT);
    expect(kitNameForBrand({ niche: null, style_kit: null })).toBe(DEFAULT_STYLE_KIT);
  });

  it("format → layout: story allows more b-roll than talking", () => {
    expect(layoutForFormat("story").broll).toBe("heavy");
    expect(layoutForFormat("talking").broll).toBe("light");
    expect(layoutForFormat(null)).toEqual(layoutForFormat("talking"));
  });
});

describe("scenes: the script says when, the kit says which", () => {
  const beats: Beat[] = [
    { role: "hook", start_s: 0, end_s: 3 },
    { role: "story", start_s: 3, end_s: 5, broll: "laptop" },
    { role: "point", start_s: 5, end_s: 7, text: "Pick one offer" },
    { role: "example", start_s: 7, end_s: 9 },
    { role: "point", start_s: 9, end_s: 11, text: "Double the price" },
    { role: "cta", start_s: 11, end_s: 13 },
  ];
  const types = (kit: Parameters<typeof planScenes>[1]) => planScenes(beats, kit).map((s) => s.type);

  it("a hook is always the full face; a cta is the end card", () => {
    for (const kit of STYLE_KIT_NAMES) {
      expect(types(kit)[0]).toBe("full_face");
      expect(types(kit)[5]).toBe("end_card");
    }
  });

  it("calm kits never use the circle: a story moment becomes a split screen", () => {
    expect(types("energetic")[1]).toBe("split"); // the wanted split screens come first
    expect(types("professional")[1]).toBe("split");
    expect(types("trust")[1]).toBe("split");
  });

  it("premium has no point cards; a scene that needs b-roll or text without it never shows it", () => {
    expect(types("premium")[2]).toBe("side_card"); // no point cards there: a small card over the face
    expect(types("energetic")[3]).toBe("side_card"); // an example with no b-roll: a card over the face
    expect(planScenes([{ role: "stat", start_s: 0, end_s: 1 }], "trust")[0].type).toBe("full_face"); // a stat with no text
  });

  it("every scene is one the kit allows, with the beat's own times", () => {
    for (const kit of STYLE_KIT_NAMES) {
      for (const [i, s] of planScenes(beats, kit).entries()) {
        expect(KIT_SCENES[kit]).toContain(s.type);
        expect([s.start_s, s.end_s]).toEqual([beats[i].start_s, beats[i].end_s]);
      }
    }
  });

  it("the speaker is never zoomed, in any kit", () => {
    expect(planScenes(beats, "trust").some((s) => s.punch_in)).toBe(false);
    const faces = planScenes(beats, "professional").filter((s) => s.type === "full_face" || s.type === "face_card");
    expect(faces.some((s) => s.punch_in)).toBe(false);
  });
});

describe("the edit job takes the caption style and colour from the kit", () => {
  const ctx = (brand: Record<string, unknown>, editManifest: unknown = null) =>
    ({
      video: { id: "90000000-0000-4000-8000-000000000002", raw_path: "raw/b/v.mp4", ai_label: true, watermark: false, edit_manifest: editManifest },
      script: { display_text: "Hi there", edit_plan: { broll_moments: [] }, hook: "Hi", cta: "Bye", broll_keywords: [] },
      post: { format: "talking" },
      brand,
    }) as unknown as Parameters<typeof editJobFor>[0];

  it("a lawyer gets small_box captions in the professional colour", () => {
    const job = editJobFor(ctx({ niche: "lawyer" }));
    expect(job.captionStyle).toBe("small_box");
    expect(job.brandColour).toBe(STYLE_KITS.professional.highlight);
  });

  it("the admin's kit wins over the niche", () => {
    expect(editJobFor(ctx({ niche: "lawyer", style_kit: "premium" })).captionStyle).toBe(kitForBrand({ style_kit: "premium" }).caption_style);
  });
});
