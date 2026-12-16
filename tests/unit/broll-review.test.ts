// Template B-roll (owner, 7 Dec 2026; automatic since 11 Dec 2026): parts from the script, offers per
// part, the AI's picture check picks, one start wins, and "Pick new B-roll" from the QA queue.
// Everything here is fake: no network.
import { describe, expect, it, vi } from "vitest";
import type { StockCard } from "@/lib/broll";
import {
  autoPicks,
  BROLL_REVIEW_ERRORS,
  choicesFrom,
  planFromChoices,
  prepareBrollReview,
  reopenBrollReview,
  startTemplateEdit,
  type BrollReviewRow,
  type BrollReviewStore,
} from "@/lib/broll-review";
import { draftParts, followAt, iconFor, templatePartsFor } from "@/lib/template-edit";
import { planTemplateScenes, VIDEO_TEMPLATES } from "@/lib/templates";

const VIDEO = "20000000-0000-4000-8000-000000000002";
const BRAND = "10000000-0000-4000-8000-000000000001";

const words = (list: [string, number, number][]) => list.map(([text, start_s, end_s]) => ({ text, start_s, end_s }));
const W = words([
  ["Airbnb", 0.2, 0.8], ["ki", 0.8, 1], ["kahani", 1, 1.5],
  ["2007", 2, 2.6], ["mein", 2.6, 2.8], ["do", 2.8, 3], ["dost", 3, 3.4], ["rent", 3.4, 3.8], ["nahi", 3.8, 4], ["de", 4, 4.2], ["pa", 4.2, 4.4], ["rahe", 4.4, 4.7],
  ["unhon", 5, 5.3], ["ne", 5.3, 5.4], ["flat", 5.4, 5.8], ["mein", 5.8, 6], ["mattress", 6, 6.6], ["bichhaye", 6.6, 7.2],
  ["follow", 8, 8.4], ["karo", 8.4, 8.8],
]);
const BEATS = [
  { role: "hook" as const, start_s: 0, end_s: 2, text: "Airbnb" },
  { role: "point" as const, start_s: 2, end_s: 5, text: "do dost", broll: "two friends talking" },
  { role: "story" as const, start_s: 5, end_s: 7.8, text: "flying cars", broll: "air mattress apartment" },
  { role: "cta" as const, start_s: 7.8, end_s: 9 },
];

const card = (id: string, kind: "video" | "photo" = "video"): StockCard => ({
  id, kind, provider: "Pexels", thumb: `https://images.pexels.com/${id}.jpg`, play: null, file: `https://videos.pexels.com/${id}.mp4`,
  width: 1920, height: 1080, duration_s: kind === "video" ? 8 : 0, credit: { provider: "Pexels", video_url: "https://www.pexels.com/", author: null, author_url: null },
});

describe("template parts from the script", () => {
  const parts = draftParts({ beats: BEATS, words: W, emphasis: ["mattress"], backups: { "two friends talking": "friends sofa" } });

  it("hook and ask stay on the speaker; only the middle parts get a stock search", () => {
    expect(parts.map((p) => [p.role, p.search])).toEqual([
      ["hook", null],
      ["point", "two friends talking"],
      ["point", "air mattress apartment"],
      ["cta", null],
    ]);
    expect(parts[1]!.backup).toBe("friends sofa");
    expect(parts[1]!.line).toBe("2007 mein do dost rent nahi de pa rahe");
  });

  it("on-screen words are always said: a big number only when a number is said, a keyword only from the part's words", () => {
    expect(parts[0]!.giant).toEqual({ text: "AIRBNB", at_s: 0.2 });
    expect(parts[1]).toMatchObject({ giant: { text: "2007", at_s: 2 }, keyword: { text: "DO DOST", at_s: 2.8 } });
    // "flying cars" is never said: the emphasis word is used instead.
    expect(parts[2]!.keyword).toEqual({ text: "MATTRESS", at_s: 6 });
    expect(parts[2]!.giant).toBeUndefined();
  });

  it("picks an icon only when the words fit one", () => {
    expect(parts[1]!.icon).toBe("money"); // rent
    expect(parts[2]!.icon).toBe("home"); // flat
    expect(iconFor("kuch bhi nahi")).toBeUndefined();
    expect(followAt(W, 7.8)).toBe(8);
  });

  it("a part with a chosen clip becomes a split; a part with none gets a design over the speaker", () => {
    const plan = planFromChoices({ template: "bold_pop", scenes: parts.map((p) => ({ ...p, candidates: [] })) }, { "2": card("pexels:1"), "3": null });
    const scenes = planTemplateScenes(VIDEO_TEMPLATES.bold_pop, templatePartsFor(plan, { 2: "part-2" }));
    expect(scenes.map((s) => s.kind)).toEqual(["face", "split", "face", "face"]);
    expect(scenes[2]!.keyword?.text).toBe("MATTRESS");
  });
});

function memoryReviews(): BrollReviewStore & { rows: Map<string, BrollReviewRow> } {
  const rows = new Map<string, BrollReviewRow>();
  return {
    rows,
    async get(id) {
      return structuredClone(rows.get(id) ?? null);
    },
    async save(row) {
      rows.set(row.video_id, { ...structuredClone(row), status: "waiting", choices: {}, decided_by: null, decided_at: null, created_at: "2026-12-07T00:00:00Z" });
    },
    async setScenes(id, scenes) {
      const row = rows.get(id);
      if (row?.status === "waiting") row.scenes = structuredClone(scenes);
    },
    async claim(id, choices, by) {
      const row = rows.get(id);
      if (row?.status !== "waiting") return false;
      Object.assign(row, { status: "chosen", choices: structuredClone(choices), decided_by: by });
      return true;
    },
    async reopen(id) {
      const row = rows.get(id);
      if (row?.status !== "chosen") return false;
      row.status = "waiting";
      return true;
    },
  };
}

const transcript = { language: "ur", duration_s: 9, words: W.map((w) => ({ text: w.text, start_s: w.start_s, end_s: w.end_s })) };
const DISPLAY = W.map((w) => w.text).join(" ");
function context(over: { status?: string; template?: string | null; manifest?: unknown; colour?: string | null; background?: unknown } = {}) {
  return {
    video: {
      id: VIDEO, brand_id: BRAND, post_id: "p", status: over.status ?? "audio_qa", raw_path: `raw/${BRAND}/${VIDEO}.mp4`,
      transcript, ai_label: false, watermark: false, edit_manifest: over.manifest ?? null,
    },
    script: { id: "s", display_text: DISPLAY, hook: "Airbnb ki kahani", cta: "follow karo", broll_keywords: [], edit_plan: { broll_moments: [], emphasis_words: ["mattress"], beats: [] } },
    post: { id: "p", status: "rendering", format: "story" },
    brand: { name: "Zain", niche: "coach", video_template: over.template === undefined ? "bold_pop" : over.template, video_colour: over.colour ?? null, video_background: over.background ?? null },
  };
}
const pipeline = (ctx: ReturnType<typeof context>) => ({
  getGateContext: vi.fn(async () => structuredClone(ctx)),
  moveVideo: vi.fn(async (_id: string, _to: string, from: string[]) => from.includes(ctx.video.status)),
  setPostStatus: vi.fn(async () => {}),
});

describe("the B-roll list", () => {
  const director = {
    direct: vi.fn(async () => ({
      beats: [
        { role: "hook" as const, at_words: "Airbnb ki", text: "Airbnb", broll: "" },
        { role: "point" as const, at_words: "2007 mein", text: "do dost", broll: "two friends talking" },
        { role: "story" as const, at_words: "unhon ne", text: "", broll: "air mattress apartment" },
        { role: "cta" as const, at_words: "follow karo", text: "", broll: "" },
      ],
      backups: {},
    })),
    pick: vi.fn(),
  };

  it("offers videos then photos for each middle part only", async () => {
    const reviews = memoryReviews();
    const search = vi.fn(async (keyword: string, kind: "video" | "photo") => [card(`${kind}:${keyword}`, kind)]);
    const outcome = await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search, director: director as never });
    expect(outcome).toEqual({ status: "waiting", parts: 4, offered: 4 });
    const row = reviews.rows.get(VIDEO)!;
    expect(row).toMatchObject({ status: "waiting", template: "bold_pop", brand_id: BRAND });
    expect(row.scenes.map((s) => s.candidates.map((c) => c.id))).toEqual([
      [],
      ["video:two friends talking", "photo:two friends talking"],
      ["video:air mattress apartment", "photo:air mattress apartment"],
      [],
    ]);
    expect(director.pick).not.toHaveBeenCalled();
  });

  it("does nothing for a brand without a template; a failed search is an empty list, not an error", async () => {
    const reviews = memoryReviews();
    const search = vi.fn(async () => {
      throw new Error("Pexels down");
    });
    expect(await prepareBrollReview(VIDEO, { pipeline: pipeline(context({ template: null })) as never, reviews, search, director: director as never })).toMatchObject({ status: "skipped" });
    expect(await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search, director: director as never })).toEqual({ status: "waiting", parts: 4, offered: 0 });
  });

  it("the AI picks one fitting offer per part from the pictures; nothing fits → a design; a clip is used once", async () => {
    const reviews = memoryReviews();
    const offers = (keyword: string) => ["v1", "v2", "v3", "v4", "p1"].map((id) => card(`${keyword}:${id}`, id.startsWith("p") ? "photo" : "video"));
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async (keyword, kind) => (kind === "video" ? offers(keyword).slice(0, 4) : offers(keyword).slice(4)), director: director as never });
    const review = reviews.rows.get(VIDEO)!;
    const loadPreview = vi.fn(async (c: StockCard) => ({ mediaType: "image/jpeg" as const, data: c.id }));
    // Part 2: nothing in the first three fits, the 4th does. Part 3: nothing fits at all.
    const pick = vi.fn(async ({ line, images }: { line: string; images: { data: string }[] }) => {
      if (line.startsWith("2007")) return images[0]!.data.endsWith(":v4") ? [1] : [];
      return [];
    });
    const picks = await autoPicks(review, { director: { pick }, loadPreview });
    expect(picks).toEqual({ "2": "two friends talking:v4", "3": null });
    // At most 6 offers, 3 at a time: part 3 was asked twice (5 offers → 3 + 2).
    expect(pick.mock.calls.filter(([input]) => !input.line.startsWith("2007")).map(([input]) => input.images.length)).toEqual([3, 2]);

    // Pick new B-roll: the clip of the last edit is not chosen again.
    const again = await autoPicks(review, { director: { pick: async () => [1] }, loadPreview }, new Set(["two friends talking:v1"]));
    expect(again["2"]).toBe("two friends talking:v2");
  });

  it("a failed picture check or a picture that does not load never gives an unchecked clip", async () => {
    const reviews = memoryReviews();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a"), card("b")], director: director as never });
    const review = reviews.rows.get(VIDEO)!;
    const broken = await autoPicks(review, { director: { pick: async () => { throw new Error("AI down"); } }, loadPreview: async (c) => ({ mediaType: "image/jpeg", data: c.id }) });
    expect(Object.values(broken).every((v) => v === null)).toBe(true);
    const noPictures = vi.fn(async () => [1]);
    const none = await autoPicks(review, { director: { pick: noPictures }, loadPreview: async () => { throw new Error("404"); } });
    expect(Object.values(none).every((v) => v === null)).toBe(true);
    expect(noPictures).not.toHaveBeenCalled();
    // Sample clips (MOCK_PEXELS) have no picture: the first is taken without asking.
    const sample = { scenes: review.scenes.map((s) => ({ ...s, candidates: s.role === "point" ? [card("mock:x"), card("mock:y")] : [] })) };
    expect(await autoPicks(sample, { director: { pick: noPictures }, loadPreview: async () => { throw new Error("no"); } })).toEqual({ "2": "mock:x", "3": "mock:y" });
  });

  it("the edit starts with the picks: chosen clips go to the editor, None makes a design, and only one start wins", async () => {
    const reviews = memoryReviews();
    const search = vi.fn(async (keyword: string, kind: "video" | "photo") => [card(`${kind}:${keyword}`, kind)]);
    const ctx = context();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(ctx) as never, reviews, search, director: director as never });
    const start = vi.fn(async () => {});
    const p = pipeline(ctx);
    await startTemplateEdit({ videoId: VIDEO, picks: { "2": "photo:two friends talking", "3": null }, admin: "a@b.c" }, { pipeline: p as never, reviews, start });
    const [job, key] = start.mock.calls[0] as unknown as [{ templatePlan: { template: string; parts: { media: { id: string } | null }[] }; sceneRenderer: string }, string];
    expect(key).toBe(`edit-${VIDEO}-broll`);
    expect(job.sceneRenderer).toBe("remotion");
    expect(job.templatePlan.template).toBe("bold_pop");
    expect(job.templatePlan.parts.map((x) => x.media?.id ?? null)).toEqual([null, "photo:two friends talking", null, null]);
    expect(p.setPostStatus).toHaveBeenCalledWith("p", "editing", null);
    expect(reviews.rows.get(VIDEO)).toMatchObject({ status: "chosen", decided_by: "a@b.c" });
    // A second click (another tab) changes nothing.
    await expect(startTemplateEdit({ videoId: VIDEO, picks: {}, admin: "x@y.z" }, { pipeline: p as never, reviews, start })).rejects.toThrow(BROLL_REVIEW_ERRORS.taken);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("the edit uses the brand's colour as it is when the edit starts (changed since = the new one; none = the template's)", async () => {
    const run = async (colour: string | null) => {
      const reviews = memoryReviews();
      await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a")], director: director as never });
      const start = vi.fn(async () => {});
      // The client changed the colour after the B-roll search: the edit reads the brand again.
      await startTemplateEdit({ videoId: VIDEO, picks: {}, admin: "auto" }, { pipeline: pipeline(context({ colour })) as never, reviews, start });
      return (start.mock.calls[0] as unknown as [{ templatePlan: { colour?: string } }])[0].templatePlan;
    };
    expect((await run("#ff3d8b")).colour).toBe("#FF3D8B");
    expect(await run(null)).not.toHaveProperty("colour");
    expect(await run("pink")).not.toHaveProperty("colour");
  });

  it("Studio Pop: the edit uses the brand's background as it is when the edit starts; other templates never get one", async () => {
    const bg = { kind: "pattern", colour: "#16161A", pattern: "grid", photo: null };
    const run = async (template: "studio_pop" | "bold_pop", background: unknown) => {
      const reviews = memoryReviews();
      await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a")], director: director as never });
      reviews.rows.get(VIDEO)!.template = template;
      const start = vi.fn(async () => {});
      await startTemplateEdit({ videoId: VIDEO, picks: {}, admin: "auto" }, { pipeline: pipeline(context({ background })) as never, reviews, start });
      return (start.mock.calls[0] as unknown as [{ templatePlan: { background?: unknown } }])[0].templatePlan;
    };
    expect((await run("studio_pop", bg)).background).toEqual(bg);
    expect(await run("studio_pop", null)).not.toHaveProperty("background");
    expect(await run("studio_pop", { kind: "neon" })).not.toHaveProperty("background");
    expect(await run("bold_pop", bg)).not.toHaveProperty("background");
  });

  it("the edit carries a kept music and volume; none = picked for you", async () => {
    const reviews = memoryReviews();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a")], director: director as never });
    const start = vi.fn(async () => {});
    await startTemplateEdit({ videoId: VIDEO, picks: {}, admin: "a@b.c", music: "calm-piano.mp3", volume: 75 }, { pipeline: pipeline(context()) as never, reviews, start });
    const [job] = start.mock.calls[0] as unknown as [{ musicName?: string; musicGainDb?: number }];
    expect(job.musicName).toBe("calm-piano.mp3");
    expect(job.musicGainDb).toBe(-8);

    const other = memoryReviews();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews: other, search: async () => [card("a")], director: director as never });
    const start2 = vi.fn(async () => {});
    await startTemplateEdit({ videoId: VIDEO, picks: {}, admin: "a@b.c" }, { pipeline: pipeline(context()) as never, reviews: other, start: start2 });
    const [plain] = start2.mock.calls[0] as unknown as [{ musicName?: string; musicGainDb?: number }];
    expect(plain.musicName).toBeUndefined();
    expect(plain.musicGainDb).toBeUndefined();
  });

  it("refuses a pick that is not on the list, and waits again when the edit cannot start", async () => {
    const reviews = memoryReviews();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a")], director: director as never });
    expect(() => choicesFrom(reviews.rows.get(VIDEO)!, { "2": "made-up" })).toThrow(BROLL_REVIEW_ERRORS.bad_pick);
    await expect(
      startTemplateEdit({ videoId: VIDEO, picks: { "2": "a" }, admin: "a@b.c" }, { pipeline: pipeline(context()) as never, reviews, start: async () => { throw new Error("no worker"); } }),
    ).rejects.toThrow(/could not be started/);
    expect(reviews.rows.get(VIDEO)!.status).toBe("waiting");
  });

  it("Pick new B-roll: only a template video in the queue goes back, with its last choices kept (so they can be avoided)", async () => {
    const reviews = memoryReviews();
    await prepareBrollReview(VIDEO, { pipeline: pipeline(context()) as never, reviews, search: async () => [card("a")], director: director as never });
    await startTemplateEdit({ videoId: VIDEO, picks: { "2": "a" }, admin: "a@b.c" }, { pipeline: pipeline(context()) as never, reviews, start: async () => {} });
    const plan = planFromChoices(reviews.rows.get(VIDEO)!, reviews.rows.get(VIDEO)!.choices);
    const manifest = {
      version: 1, raw_duration_s: 9, format: "story", caption_style: "big_words", captions: [], broll: [], protected: null, music: null,
      ai_label: false, watermark: false, not_applied: [], template_plan: plan,
    };
    await expect(reopenBrollReview(VIDEO, { pipeline: pipeline(context({ status: "ready", manifest })) as never, reviews })).rejects.toThrow(/no longer waiting/);
    await expect(reopenBrollReview(VIDEO, { pipeline: pipeline(context({ status: "team_review" })) as never, reviews })).rejects.toThrow(BROLL_REVIEW_ERRORS.not_template);
    const p = pipeline(context({ status: "team_review", manifest }));
    await reopenBrollReview(VIDEO, { pipeline: p as never, reviews });
    expect(p.moveVideo).toHaveBeenCalledWith(VIDEO, "audio_qa", ["team_review"], null);
    expect(reviews.rows.get(VIDEO)).toMatchObject({ status: "waiting", choices: { "2": { id: "a" } } });
  });
});

describe("keywords keep a name whole", () => {
  it("'BnB' becomes AIR BNB and 'San' becomes SAN FRANCISCO; lower-case words stay alone", () => {
    const w = words([
      ["Air", 0, 0.4], ["BnB", 0.4, 0.8], ["bhi", 0.8, 1], ["shuru", 1, 1.4], ["kiya.", 1.4, 2],
      ["Do", 2, 2.3], ["hazaar", 2.3, 2.7], ["saat,", 2.7, 3], ["San", 3, 3.3], ["Francisco.", 3.3, 4],
      ["rent", 4, 4.4], ["nahi", 4.4, 4.8],
    ]);
    const parts = draftParts({
      beats: [
        { role: "hook", start_s: 0, end_s: 2 },
        { role: "point", start_s: 2, end_s: 4, broll: "san francisco" },
        { role: "point", start_s: 4, end_s: 4.8, broll: "rent" },
      ],
      words: w,
      emphasis: ["BnB", "San", "rent"],
      backups: {},
    });
    expect(parts[0]!.keyword?.text ?? parts[0]!.giant?.text).toBe("AIR BNB");
    expect(parts[1]!.keyword?.text).toBe("SAN FRANCISCO");
    expect(parts[1]!.keyword?.at_s).toBe(3);
    expect(parts[2]!.keyword?.text).toBe("RENT");
  });
});
