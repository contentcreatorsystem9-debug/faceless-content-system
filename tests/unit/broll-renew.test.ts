import { describe, expect, it, vi } from "vitest";
import { applyBrollFixes, brollParts, renewBroll, withCardSearches, withoutRenew } from "@/lib/broll-renew";
import { brollAppliedMessage, cardsAppliedMessage, isPlainCardFix } from "@/lib/card-fix";
import { faceSettingsOf, templatePlanSchema, type TemplatePlan } from "@/lib/template-edit";

// New B-roll for some parts (owner, 19 Dec 2026). The AI's picture check is a fake here: no Claude.

const card = (id: string, kind: "video" | "photo" = "video") => ({
  id, kind, provider: "Pexels" as const, thumb: "", play: null, file: `https://x/${id}`, width: 1920, height: 1080, duration_s: 6,
  credit: { provider: "Pexels" as const, video_url: "https://www.pexels.com/", author: "A", author_url: null },
});
const plan = (over: Partial<TemplatePlan> = {}): TemplatePlan =>
  templatePlanSchema.parse({
    template: "studio_pop",
    parts: [
      { n: 1, role: "hook", start_s: 0, end_s: 2, line: "Hi", search: null, backup: null, media: null },
      { n: 2, role: "point", start_s: 2, end_s: 5, line: "Air mattress bichha diye", search: "air mattress", backup: "bed", media: card("old-1"), more_media: [card("old-2")] },
      { n: 3, role: "point", start_s: 5, end_s: 8, line: "Conference tha", search: "conference", backup: null, media: card("old-3") },
      { n: 4, role: "cta", start_s: 8, end_s: 10, line: "Follow", search: null, backup: null, media: null },
    ],
    ...over,
  });
const preview = vi.fn(async () => ({ mediaType: "image/jpeg" as const, data: "x" }));

describe("renewBroll", () => {
  it("Studio Pop: the asked part gets new fitting pictures (main + more), never one the video already shows; other parts stay", async () => {
    const offers = [card("old-3"), card("new-1"), card("new-2"), card("new-3")];
    const search = vi.fn(async (_k: string, kind: "video" | "photo") => (kind === "video" ? offers : []));
    const pick = vi.fn(async () => [1, 2, 3]);
    const out = await renewBroll(
      plan({ renew_parts: [2], card_fixes: [{ part: 2, show: "two", hide: ["old-2"] }, { part: 3, show: "auto", hide: ["old-3"] }] }),
      { search, loadPreview: preview, director: { pick } },
    );
    expect(out.renewed).toEqual([2]);
    expect(search).toHaveBeenCalledWith("air mattress", "video");
    expect(out.plan.parts[1]!.media?.id).toBe("new-1");
    expect(out.plan.parts[1]!.more_media?.map((c) => c.id)).toEqual(["new-2", "new-3"]);
    expect(out.plan.parts[2]!.media?.id).toBe("old-3");
    // The renewed part's left-out list goes (those pictures are gone); how it shows them stays.
    expect(out.plan.card_fixes).toEqual([{ part: 2, show: "two", hide: [] }, { part: 3, show: "auto", hide: ["old-3"] }]);
    expect(out.plan.renew_parts).toBeUndefined();
  });

  it("nothing fits, the search fails, or the part has no search: the old pictures stay", async () => {
    const none = await renewBroll(plan({ renew_parts: [2] }), { search: vi.fn(async () => [card("new-1")]), loadPreview: preview, director: { pick: vi.fn(async () => []) } });
    expect(none).toMatchObject({ renewed: [], kept: [2] });
    expect(none.plan.parts[1]!.media?.id).toBe("old-1");
    const broken = await renewBroll(plan({ renew_parts: [2] }), { search: vi.fn(async () => { throw new Error("down"); }), loadPreview: preview, director: { pick: vi.fn() } });
    expect(broken.plan.parts[1]!.more_media?.map((c) => c.id)).toEqual(["old-2"]);
    const hook = await renewBroll(plan({ renew_parts: [1] }), { search: vi.fn(), loadPreview: preview, director: { pick: vi.fn() } });
    expect(hook.kept).toEqual([1]);
  });

  it("the Cards box's renew mark counts too, and is gone after", async () => {
    const out = await renewBroll(plan({ card_fixes: [{ part: 3, show: "auto", hide: [], renew: true }] }), {
      search: vi.fn(async (_k: string, kind: "video" | "photo") => (kind === "video" ? [card("new-9")] : [])),
      loadPreview: preview,
      director: { pick: vi.fn(async () => [1]) },
    });
    expect(out.renewed).toEqual([3]);
    expect(out.plan.parts[2]!.media?.id).toBe("new-9");
    // A plain fix is not kept.
    expect(out.plan.card_fixes).toEqual([]);
  });

  it("helpers: B-roll parts, no marks left, plain fixes, messages", () => {
    expect(brollParts(plan())).toEqual([2, 3]);
    expect(withoutRenew(plan({ renew_parts: [2], card_fixes: [{ part: 2, show: "one", hide: [], renew: true }] }))).toMatchObject({ card_fixes: [{ part: 2, show: "one", hide: [] }] });
    expect(withoutRenew(plan({ renew_parts: [2] })).renew_parts).toBeUndefined();
    expect(isPlainCardFix({ part: 2, show: "auto", hide: [], renew: true })).toBe(false);
    expect(cardsAppliedMessage([{ part: 2, show: "auto", hide: [], renew: true }])).toContain("new pictures for part 2");
    expect(cardsAppliedMessage([{ part: 2, show: "one", hide: [] }])).toContain("No AI and no HeyGen");
  });
});

describe("B-roll per scene (owner, 19 Dec 2026): one part's clip, every template", () => {
  it("new = a one-time mark (with the team's words kept as the part's search); none = a design there", () => {
    const out = applyBrollFixes(plan({ template: "bold_pop", renew_parts: [3] }), [
      { part: 2, action: "new", search: "air mattress bedroom" },
      { part: 3, action: "none" },
    ]);
    expect(out.renew_parts).toEqual([2]);
    expect(out.parts[1]).toMatchObject({ search: "air mattress bedroom", backup: null, media: { id: "old-1" } });
    expect(out.parts[2]!.media).toBeNull();
    expect(out.parts[2]!.more_media).toBeUndefined();
  });

  it("refuses a part with no B-roll, and a new clip with nothing to look for", () => {
    expect(() => applyBrollFixes(plan(), [{ part: 1, action: "new" }])).toThrow("Part 1 does not show B-roll.");
    const noSearch = plan({ parts: plan().parts.map((p) => (p.n === 3 ? { ...p, search: null } : p)) });
    expect(() => applyBrollFixes(noSearch, [{ part: 3, action: "new" }])).toThrow("Write what to look for in part 3.");
    expect(applyBrollFixes(noSearch, [{ part: 3, action: "new", search: "office desk" }]).parts[2]!.search).toBe("office desk");
  });

  it("the Cards box's own words become the part's search; they are not saved in the fix", () => {
    const out = withCardSearches(plan({ card_fixes: [{ part: 2, show: "auto", hide: [], renew: true, search: "sofa bed" }] }));
    expect(out.parts[1]!.search).toBe("sofa bed");
    expect(out.card_fixes).toEqual([{ part: 2, show: "auto", hide: [], renew: true }]);
  });

  it("the box lists the middle parts with their clip on other templates; Studio Pop uses its Cards box", () => {
    const other = faceSettingsOf(plan({ template: "bold_pop" })).broll!;
    expect(other.parts.map((p) => [p.part, p.search, p.picture?.id])).toEqual([[2, "air mattress", "old-1"], [3, "conference", "old-3"]]);
    expect(faceSettingsOf(plan()).broll).toBeNull();
    expect(brollAppliedMessage([{ part: 2, action: "new" }, { part: 3, action: "none" }])).toMatch(/new clip for part 2.*part 3 will show a design.*few cents/);
    expect(brollAppliedMessage([{ part: 3, action: "none" }])).toContain("No AI and no HeyGen");
  });
});
