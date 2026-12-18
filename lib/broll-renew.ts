import type { StockCard } from "@/lib/broll";
import { autoPicks, offersFor, type AutoPickDeps, type ReviewScene } from "@/lib/broll-review";
import type { CardSearch } from "@/lib/stock-cards";
import { STUDIO_MAX_MEDIA } from "@/lib/studio-blocks";
import type { TemplatePlan } from "@/lib/template-edit";

// New B-roll for some parts of a template video (owner, 19 Dec 2026: "Pick new B-roll" on an upload,
// and "New pictures" for one part in the Cards box). The rest of the plan stays as it is: the same
// parts, Studio Pop blocks, words, music. For each part asked: fresh stock offers for its own search
// (lib/broll-review.ts offersFor), the AI's picture check (autoPicks, the same rules as the first
// pick), never a clip this video already shows. Nothing fits, or the search fails → the part keeps
// its old pictures (a new edit never comes out with fewer pictures because a search went wrong).

export type RenewDeps = AutoPickDeps & { search: CardSearch };

export type RenewResult = {
  plan: TemplatePlan;
  /** Parts that got new pictures, and parts that kept their old ones (nothing new fitted). */
  renewed: number[];
  kept: number[];
};

/** Every part that can get B-roll: the middle parts with a stock search. */
export function brollParts(plan: Pick<TemplatePlan, "parts">): number[] {
  return plan.parts.filter((p) => p.role === "point" && !!p.search).map((p) => p.n);
}

/** The ids of every picture the plan shows now (no part gets one of these again). */
export function shownIds(plan: Pick<TemplatePlan, "parts">): Set<string> {
  return new Set(plan.parts.flatMap((p) => (p.media ? [p.media.id, ...(p.more_media ?? []).map((c) => c.id)] : [])));
}

/** The plan without the one-time "renew" marks (what the edit saves). */
export function withoutRenew(plan: TemplatePlan): TemplatePlan {
  const { renew_parts: _renew, ...rest } = plan;
  void _renew;
  return rest.card_fixes ? { ...rest, card_fixes: rest.card_fixes.map(({ renew: _r, ...f }) => (void _r, f)) } : rest;
}

export async function renewBroll(plan: TemplatePlan, deps: RenewDeps, avoid: ReadonlySet<string> = new Set()): Promise<RenewResult> {
  const asked = new Set([...(plan.renew_parts ?? []), ...(plan.card_fixes ?? []).filter((f) => f.renew).map((f) => f.part)]);
  const out = withoutRenew({ ...plan, parts: plan.parts.map((p) => ({ ...p })) });
  const renewed: number[] = [];
  const kept: number[] = [];
  const studio = plan.template === "studio_pop";
  const never = new Set([...avoid, ...shownIds(plan)]);
  for (const part of out.parts) {
    if (!asked.has(part.n)) continue;
    if (part.role !== "point" || !part.search) {
      kept.push(part.n);
      continue;
    }
    const candidates = (await offersFor(deps.search, part.search, part.backup)).filter((c) => !never.has(c.id));
    const { media: _m, more_media: _more, ...draft } = part;
    void _m;
    void _more;
    const scene: ReviewScene = { ...draft, candidates };
    const extras: Record<string, string[]> = {};
    const picks = await autoPicks({ scenes: [scene] }, deps, never, studio ? extras : undefined);
    const first = candidates.find((c) => c.id === picks[String(part.n)]);
    if (!first) {
      kept.push(part.n);
      continue;
    }
    const more = (extras[String(part.n)] ?? [])
      .map((id) => candidates.find((c) => c.id === id))
      .filter((c): c is StockCard => !!c)
      .slice(0, STUDIO_MAX_MEDIA - 1);
    part.media = first;
    if (studio && more.length > 0) part.more_media = more;
    else delete part.more_media;
    for (const c of [first, ...more]) never.add(c.id);
    renewed.push(part.n);
  }
  // The old pictures of a renewed part are gone, so the fixes that left some of them out go too
  // (how the part shows its pictures stays).
  if (out.card_fixes && renewed.length > 0) {
    out.card_fixes = out.card_fixes.map((f) => (renewed.includes(f.part) ? { ...f, hide: [] } : f)).filter((f) => f.show !== "auto" || f.hide.length > 0);
  }
  return { plan: out, renewed, kept };
}
