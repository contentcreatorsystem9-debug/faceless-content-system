import { describe, expect, it, vi } from "vitest";
import type { StockCard } from "@/lib/broll";
import type { EditJob } from "@/lib/edit-flow";
import { uploadMetaSchema } from "@/lib/uploads/meta";
import { templateJob, uploadTemplatePlan, withPerson } from "@/lib/uploads/template";
import { stretchingDirector } from "@/lib/uploads/script";

// Upload & Edit on a template (11 Dec 2026): the team picks a look with the upload; the AI splits
// the words into parts and picks clips, and the template draws the video.

const ID = "30000000-0000-4000-8000-000000000003";
const W: [string, number, number][] = [
  ["Airbnb", 0.2, 0.8], ["ki", 0.8, 1], ["kahani", 1, 1.5],
  ["2007", 2, 2.6], ["mein", 2.6, 2.8], ["do", 2.8, 3], ["dost", 3, 3.4], ["rent", 3.4, 3.8], ["nahi", 3.8, 4], ["de", 4, 4.2], ["pa", 4.2, 4.4], ["rahe", 4.4, 4.7],
  ["unhon", 5, 5.3], ["ne", 5.3, 5.4], ["flat", 5.4, 5.8], ["mein", 5.8, 6], ["mattress", 6, 6.6], ["bichhaye", 6.6, 7.2],
  ["follow", 8, 8.4], ["karo", 8.4, 8.8],
];
const meta = {
  id: ID,
  display_text: W.map(([t]) => t).join(" "),
  transcript: { language: "ur", duration_s: 9, words: W.map(([text, start_s, end_s]) => ({ text, start_s, end_s })) },
};

const card = (id: string): StockCard => ({
  id, kind: "video", provider: "Pexels", thumb: `https://images.pexels.com/${id}.jpg`, play: null, file: `https://videos.pexels.com/${id}.mp4`,
  width: 1920, height: 1080, duration_s: 8, credit: { provider: "Pexels", video_url: "https://www.pexels.com/", author: null, author_url: null },
});

const directorWith = (pick: (input: { search: string }) => Promise<number[]>) => ({
  direct: vi.fn(async () => ({
    beats: [
      { role: "hook" as const, at_words: "Airbnb ki", text: "Airbnb", broll: "" },
      { role: "point" as const, at_words: "2007 mein", text: "do dost", broll: "two friends talking" },
      { role: "story" as const, at_words: "unhon ne", text: "", broll: "air mattress apartment" },
      { role: "cta" as const, at_words: "follow karo", text: "", broll: "" },
    ],
    backups: {},
  })),
  pick: vi.fn(pick),
});

describe("uploadTemplatePlan", () => {
  it("parts from the director, the AI's clip picks, and the chosen look", async () => {
    const director = directorWith(async ({ search }) => (search === "two friends talking" ? [2] : []));
    const search = vi.fn(async (keyword: string, kind: "video" | "photo") => (kind === "video" ? [card(`${keyword}:1`), card(`${keyword}:2`)] : []));
    const plan = await uploadTemplatePlan(meta, "luxury_gold", { director, search, loadPreview: async (c) => ({ mediaType: "image/jpeg", data: c.id }) });
    expect(plan.template).toBe("luxury_gold");
    expect(plan.parts.map((p) => p.role)).toEqual(["hook", "point", "point", "cta"]);
    // The second offer fitted the first middle part; nothing fitted the second: a design there.
    expect(plan.parts.map((p) => p.media?.id ?? null)).toEqual([null, "two friends talking:2", null, null]);
    expect(search).toHaveBeenCalledWith("two friends talking", "video");
  });

  it("the director failing: the whole video is one part on the speaker, still on the template", async () => {
    const director = { direct: vi.fn(async () => { throw new Error("AI down"); }), pick: vi.fn() };
    const search = vi.fn(async () => [card("x")]);
    const plan = await uploadTemplatePlan(meta, "bold_pop", { director, search, loadPreview: async () => ({ mediaType: "image/jpeg", data: "" }) });
    expect(plan.parts).toHaveLength(1);
    expect(plan.parts[0]).toMatchObject({ role: "hook", media: null });
    expect(search).not.toHaveBeenCalled();
  });

  it("Studio Pop through the real upload path asks Claude for the blocks (17 Dec 2026: the stretching wrapper dropped it and the rules alone chose)", async () => {
    const studio = vi.fn(async (input: { parts: { n: number }[] }) => input.parts.map((p) => ({ n: p.n, block: "big_word" as const, big: "", label: "", sticker: "", card: "none" as const, names: [], place: "", mood: "" as const })));
    const base = { ...directorWith(async () => []), studio };
    // The same wrapper trigger/upload-edit.ts puts around the director.
    const plan = await uploadTemplatePlan(meta, "studio_pop", { director: stretchingDirector(base), search: async () => [], loadPreview: async () => ({ mediaType: "image/jpeg", data: "" }) });
    expect(studio).toHaveBeenCalledTimes(1);
    expect(plan.studio?.by).toBe("ai");
  });

  it("no words heard: a plain refusal", async () => {
    const director = directorWith(async () => []);
    await expect(uploadTemplatePlan({ ...meta, transcript: null }, "bold_pop", { director, search: async () => [], loadPreview: async () => ({ mediaType: "image/jpeg", data: "" }) })).rejects.toThrow(/No words were heard/);
  });
});

describe("the upload's edit job on a template", () => {
  const base = { videoId: ID, sceneRenderer: "none", savedPlan: { version: 1 } } as unknown as EditJob;
  const plan = { template: "bold_pop" as const, parts: [] };

  it("templateJob: the template draws the picture; no old scene plan", () => {
    expect(templateJob(base, plan)).toMatchObject({ sceneRenderer: "remotion", templatePlan: plan, savedPlan: null });
  });

  it("withPerson: the name and role go on the end card, only on a template video with a name", () => {
    const onTemplate = templateJob(base, plan);
    expect(withPerson(onTemplate, { person_name: " Zain Ahmed ", person_role: "Business Coach" }).scenesBrand).toEqual({ name: "Zain Ahmed", tag: "Business Coach", role_label: "Business Coach" });
    expect(withPerson(onTemplate, { person_name: "Zain", person_role: null }).scenesBrand).toEqual({ name: "Zain", tag: "Video", role_label: "" });
    expect(withPerson(onTemplate, { person_name: null, person_role: "Coach" }).scenesBrand).toBeUndefined();
    expect(withPerson(base, { person_name: "Zain", person_role: null }).scenesBrand).toBeUndefined();
  });

  it("an upload saved before templates still reads: old style, no name", () => {
    const old = uploadMetaSchema.parse({ version: 1, id: ID, title: "Old", created_at: "2026-12-04T00:00:00Z", status: "ready", source_path: "uploads-src/x.mp4" });
    expect(old).toMatchObject({ template: null, person_name: null, person_role: null });
    expect(() => uploadMetaSchema.parse({ ...old, template: "not_a_look" })).toThrow();
  });
});
