import { describe, expect, it, vi } from "vitest";
import { brollParts, renewBroll, withoutRenew } from "@/lib/broll-renew";
import { cardsAppliedMessage, isPlainCardFix } from "@/lib/card-fix";
import { templatePlanSchema, type TemplatePlan } from "@/lib/template-edit";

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
