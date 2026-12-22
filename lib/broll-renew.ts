import { isStudioTemplate } from "@/lib/templates";
import type { StockCard } from "@/lib/broll";
import { autoPicks, offersFor, type AutoPickDeps, type ReviewScene } from "@/lib/broll-review";
import { PlainError } from "@/lib/plain-error";
import type { CardSearch } from "@/lib/stock-cards";
import { STUDIO_MAX_MEDIA } from "@/lib/studio-blocks";
import type { BrollFix, TemplatePlan } from "@/lib/template-edit";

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

/** Why a B-roll fix cannot be applied (the team sees it). */
export const brollFixProblem = {
  noPart: (n: number) => `Part ${n} does not show B-roll.`,
  noSearch: (n: number) => `Write what to look for in part ${n}.`,
};

/**
 * "B-roll per scene" and the Cards box's own search words, applied to the plan before the edit (pure).
 * none → the part shows no clip (a design). new → the part's search (the team's words, kept for good)
 * and a one-time renew mark. Throws a plain message for a part that cannot take it.
 */
type FixablePlan = { parts: { n: number; role: string; search: string | null; backup?: string | null; media?: unknown; more_media?: unknown }[]; renew_parts?: number[] };
export function applyBrollFixes<P extends FixablePlan>(plan: P, fixes: readonly BrollFix[]): P {
  const renew = new Set(plan.renew_parts ?? []);
  const parts = plan.parts.map((p) => ({ ...p }));
  for (const fix of fixes) {
    const part = parts.find((p) => p.n === fix.part);
    if (!part || part.role !== "point") throw new PlainError(brollFixProblem.noPart(fix.part));
    if (fix.action === "none") {
      part.media = null;
      delete part.more_media;
      renew.delete(part.n);
      continue;
    }
    if (fix.search) {
      part.search = fix.search;
      part.backup = null;
    }
    if (!part.search) throw new PlainError(brollFixProblem.noSearch(part.n));
    renew.add(part.n);
  }
  return { ...plan, parts, ...(renew.size ? { renew_parts: [...renew].sort((a, b) => a - b) } : {}) };
}

/** The Cards box's "New pictures" with the team's own words: the part searches for those from now on. */
export function withCardSearches<P extends { parts: { n: number; search: string | null; backup?: string | null }[]; card_fixes?: { part: number; renew?: boolean; search?: string }[] }>(plan: P): P {
  const asked = (plan.card_fixes ?? []).filter((f) => f.renew && f.search);
  if (asked.length === 0) return plan;
  return {
    ...plan,
    parts: plan.parts.map((p) => {
      const words = asked.find((f) => f.part === p.n)?.search;
      return words ? { ...p, search: words, backup: null } : p;
    }),
    card_fixes: plan.card_fixes!.map(({ search: _s, ...f }) => (void _s, f)),
  };
}

export async function renewBroll(plan: TemplatePlan, deps: RenewDeps, avoid: ReadonlySet<string> = new Set()): Promise<RenewResult> {
  const asked = new Set([...(plan.renew_parts ?? []), ...(plan.card_fixes ?? []).filter((f) => f.renew).map((f) => f.part)]);
  const out = withoutRenew({ ...plan, parts: plan.parts.map((p) => ({ ...p })) });
  const renewed: number[] = [];
  const kept: number[] = [];
  const studio = isStudioTemplate(plan.template);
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
