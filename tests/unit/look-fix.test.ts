import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LookFix } from "@/components/admin/look-fix";
import type { FaceSettings } from "@/lib/template-edit";
import type { TemplateId } from "@/lib/templates";

// The "Colour and background" box of the re-edit panel (QA queue and Upload & Edit).
const face = (template: TemplateId, look: FaceSettings["look"] = { colour: null, background: null }) => ({ template, look }) as FaceSettings;
const html = (settings: FaceSettings) => renderToStaticMarkup(createElement(LookFix, { videoId: "7b000000-0000-4000-8000-000000000001", face: settings, start: vi.fn() }));

describe("Colour and background box", () => {
  it("Black Studio: any colour and every background but a photo upload", () => {
    const page = html(face("black_studio"));
    expect(page).toContain("Colour and background");
    expect(page).toContain("Black Studio");
    expect(page).toContain('name="look_change"');
    expect(page).toContain('name="colour"');
    expect(page).toContain('name="background"');
    expect(page).not.toContain('type="file"');
    // Nothing changed yet: the button waits.
    expect(page).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<svg.*?<\/svg>)?\s*Apply to video/);
  });

  it("the other templates: the colour only", () => {
    const page = html(face("clean_minimal", { colour: "#1F6FEB", background: null }));
    expect(page).toContain('value="#1F6FEB"');
    expect(page).not.toContain('name="background"');
  });
});
