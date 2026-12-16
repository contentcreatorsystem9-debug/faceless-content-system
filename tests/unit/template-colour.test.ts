import { describe, expect, it } from "vitest";
import type { EditJob } from "@/lib/edit-flow";
import { templatePlanSchema } from "@/lib/template-edit";
import { colourFromForm, COLOUR_PRESETS, isLightColour, normaliseHex, VIDEO_TEMPLATES, withColour } from "@/lib/templates";
import { withPerson } from "@/lib/uploads/template";

describe("brand colour on the video templates (owner, 11 Dec 2026)", () => {
  it("reads colour codes the way people type them, and refuses anything else", () => {
    expect(normaliseHex("#ff3d8b")).toBe("#FF3D8B");
    expect(normaliseHex(" ff3d8b ")).toBe("#FF3D8B");
    expect(normaliseHex("#abc")).toBe("#AABBCC");
    for (const bad of ["", "pink", "#12345", "#GG0000", "red;", null, 7]) expect(normaliseHex(bad)).toBeNull();
    expect(colourFromForm(null)).toBeNull();
    expect(colourFromForm("")).toBeNull();
    expect(colourFromForm("#1f6feb")).toBe("#1F6FEB");
    expect(colourFromForm("blue")).toBe("bad");
    // Every swatch is a valid code.
    for (const p of COLOUR_PRESETS) expect(normaliseHex(p.hex)).toBe(p.hex);
  });

  it("the colour replaces the accent; text on it turns dark or light; no colour = the template as designed", () => {
    const tpl = VIDEO_TEMPLATES.corporate_pro;
    expect(withColour(tpl, null)).toBe(tpl);
    expect(withColour(tpl, "nonsense")).toBe(tpl);
    const pink = withColour(tpl, "#ff3d8b");
    expect(pink.colours).toEqual({ ...tpl.colours, accent: "#FF3D8B", onAccent: isLightColour("#FF3D8B") ? "#111111" : "#FFFFFF" });
    expect(withColour(tpl, "#FFE600").colours.onAccent).toBe("#111111");
    expect(withColour(tpl, "#0A1A33").colours.onAccent).toBe("#FFFFFF");
    // The table itself is never changed.
    expect(VIDEO_TEMPLATES.corporate_pro.colours.accent).toBe("#3DA9FF");
  });

  it("the saved plan keeps the colour (re-edits stay in it); a bad code is refused", () => {
    const plan = { template: "bold_pop", parts: [{ n: 1, role: "hook", start_s: 0, end_s: 2, line: "hi", search: null, backup: null, media: null }] };
    expect(templatePlanSchema.parse({ ...plan, colour: "#FF3D8B" }).colour).toBe("#FF3D8B");
    expect(templatePlanSchema.parse(plan).colour).toBeUndefined();
    expect(templatePlanSchema.safeParse({ ...plan, colour: "pink" }).success).toBe(false);
  });

  it("Upload & Edit: the chosen colour goes on every edit of the upload; none takes an old one off", () => {
    const job = { templatePlan: { template: "bold_pop", parts: [], colour: "#000000" } } as unknown as EditJob;
    expect(withPerson(job, { person_name: null, person_role: null, colour: "#22c55e" }).templatePlan?.colour).toBe("#22C55E");
    expect(withPerson(job, { person_name: null, person_role: null, colour: null }).templatePlan).not.toHaveProperty("colour");
    const named = withPerson(job, { person_name: "Zain", person_role: "Coach", colour: "#22C55E" });
    expect(named.scenesBrand?.name).toBe("Zain");
    expect(named.templatePlan?.colour).toBe("#22C55E");
    // Studio Pop's background (16 Dec 2026) goes on Studio Pop edits only.
    const bg = { kind: "solid" as const, colour: "#1E2A5A", pattern: "dots" as const, photo: null };
    const studio = { templatePlan: { template: "studio_pop", parts: [] } } as unknown as EditJob;
    expect(withPerson(studio, { person_name: null, person_role: null, colour: null, background: bg }).templatePlan?.background).toEqual(bg);
    expect(withPerson(job, { person_name: null, person_role: null, colour: null, background: bg }).templatePlan).not.toHaveProperty("background");
    expect(withPerson(studio, { person_name: null, person_role: null, colour: null, background: null }).templatePlan).not.toHaveProperty("background");
    // The old style (no template) is left alone.
    const plain = {} as EditJob;
    expect(withPerson(plain, { person_name: "Zain", person_role: null, colour: "#22C55E" })).toBe(plain);
  });
});
