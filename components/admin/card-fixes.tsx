"use client";

import { RefreshCw, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { PreviewPair, previewCardList, previewWord } from "@/components/admin/scene-preview";
import { Button } from "@/components/ui/button";
import { CARD_PLACE_LABELS, CARD_PLACES, CARD_SHOW_LABELS, isPlainCardFix, type CardFix, type CardPlace, type CardShow } from "@/lib/card-fix";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { FaceSettings } from "@/lib/template-edit";

// Re-edit box → "Cards on screen" (owner, 18 Dec 2026: "agar koi card pasand na aaye to remove ya
// change"): per part of a Studio Pop video, the pictures it shows. A picture the team does not like is
// left out; how the part shows its pictures can be changed (round the head, flying in, two, one, none).
// The video is drawn again with the same music: no AI, no HeyGen.

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;
type Cards = NonNullable<FaceSettings["cards"]>;

const field = "border-input bg-background rounded-md border px-2 py-1 text-sm";
const blank = (part: number): CardFix => ({ part, show: "auto", hide: [] });
const same = (a: CardFix, b: CardFix) =>
  a.show === b.show && (a.place ?? "auto") === (b.place ?? "auto") && !!a.renew === !!b.renew && (a.search ?? "") === (b.search ?? "") && a.hide.length === b.hide.length && a.hide.every((id) => b.hide.includes(id));
// The team's own words go with "New pictures" only, and only when long enough to search.
const sent = (f: CardFix): CardFix => {
  const { search, ...rest } = f;
  const words = (search ?? "").trim();
  return f.renew && words.length >= 2 ? { ...rest, search: words.slice(0, 80) } : rest;
};

export function CardFixes({ videoId, cards, start, previews = [], words = null }: { videoId: string; cards: Cards; start: Action; previews?: FaceSettings["previews"]; words?: FaceSettings["words"] }) {
  const saved = (part: number) => cards.fixes.find((f) => f.part === part) ?? blank(part);
  // The live preview: the scene of each part with its cards as they would be (its word as it is now).
  const sceneOf = (part: number) => previews.find((v) => v.part === part);
  const wordFixOf = (part: number) => words?.fixes.find((w) => w.part === part);
  const [fixes, setFixes] = useState<CardFix[]>(() => cards.parts.map((p) => saved(p.part)));
  const changed = fixes.some((f) => !same(f, saved(f.part)));
  const [, action, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    announce({ tone: result.status === "ok" ? "done" : "failed", title: result.status === "ok" ? "Cards applied" : "Not applied", text: result.message });
    return result;
  }, IDLE_REVISION);

  const edit = (part: number, change: (f: CardFix) => CardFix) => setFixes((all) => all.map((f) => (f.part === part ? change(f) : f)));
  const toggle = (part: number, id: string) => edit(part, (f) => ({ ...f, hide: f.hide.includes(id) ? f.hide.filter((x) => x !== id) : [...f.hide, id] }));
  // New pictures replace all of this part's pictures, so leaving some out no longer means anything.
  const renew = (part: number) => edit(part, (f) => ({ part: f.part, show: f.show, hide: [], ...(f.place ? { place: f.place } : {}), ...(f.renew ? {} : { renew: true }) }));

  if (cards.parts.length === 0) return null;
  return (
    <form action={action} className="space-y-2 rounded-lg border p-3" aria-busy={applying}>
      <div>
        <h4 className="text-sm font-medium">Cards on screen</h4>
        <p className="text-muted-foreground text-xs">
          Don&apos;t like a picture? Tap it to leave it out, or press &ldquo;New pictures&rdquo; and the AI picks other ones for that part (a few cents). Change how a part shows its pictures and watch the picture beside it change. When it looks right, apply: the video is drawn again with the same music. No HeyGen.
        </p>
      </div>
      <input type="hidden" name="video_id" value={videoId} />
      <input type="hidden" name="changes" value="[]" />
      <input type="hidden" name="comment" value="" />
      <input type="hidden" name="summary" value="Cards on screen" />
      <input type="hidden" name="card_change" value="1" />
      <input type="hidden" name="card_fixes" value={JSON.stringify(fixes.filter((f) => !isPlainCardFix(f)).map(sent))} />

      <ul className="space-y-2">
        {cards.parts.map((p) => {
          const f = fixes.find((x) => x.part === p.part) ?? blank(p.part);
          const left = p.pictures.filter((pic) => !f.hide.includes(pic.id)).length;
          const scene = sceneOf(p.part);
          const sceneWord = scene ? previewWord(scene, wordFixOf(p.part)) : null;
          return (
            <li key={p.part} className="flex flex-col gap-3 rounded-md border p-2 sm:flex-row">
              {scene ? (
                <PreviewPair
                  preview={scene}
                  now={{ word: sceneWord, cards: previewCardList(scene, saved(p.part), p.pictures) }}
                  after={{ word: sceneWord, cards: previewCardList(scene, f, p.pictures) }}
                  changed={!same(f, saved(p.part))}
                />
              ) : null}
              <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground w-14 text-xs">Part {p.part}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.line}</span>
              </div>
              <p className="text-muted-foreground mt-1 text-xs">
                System showed: {p.placed ? CARD_SHOW_LABELS[p.placed].toLowerCase() : "not known yet (shown after the next edit)"}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {p.pictures.map((pic) => {
                  const out = f.hide.includes(pic.id) || !!f.renew;
                  return (
                    <button
                      key={pic.id}
                      type="button"
                      onClick={() => toggle(p.part, pic.id)}
                      disabled={!!f.renew}
                      aria-pressed={out}
                      aria-label={out ? "Put this picture back" : "Leave this picture out"}
                      className={`relative h-24 w-14 overflow-hidden rounded-md border-2 ${out ? "border-destructive opacity-40" : "border-transparent"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- stock thumbnails from Pexels / Pixabay */}
                      <img src={pic.thumb} alt="" className="h-full w-full object-cover" />
                      {out ? <span className="bg-destructive absolute inset-x-0 bottom-0 text-[10px] font-semibold text-white">{f.renew ? "Replaced" : "Left out"}</span> : null}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select aria-label={`How part ${p.part} shows its pictures`} className={field} value={f.show} onChange={(e) => {
                    const show = e.target.value as CardShow;
                    // The place is only for one or two pictures.
                    edit(p.part, ({ place, ...x }) => ({ ...x, show, ...(place && (show === "two" || show === "one") ? { place } : {}) }));
                  }}>
                  {cards.shows.map((show) => (
                    <option key={show} value={show}>
                      {show === "auto" && p.placed ? `${CARD_SHOW_LABELS.auto} (${CARD_SHOW_LABELS[p.placed].toLowerCase()})` : CARD_SHOW_LABELS[show]}
                    </option>
                  ))}
                </select>
                {f.show === "two" || f.show === "one" ? (
                  <select aria-label={`Where part ${p.part}'s pictures sit`} className={field} value={f.place ?? "auto"} onChange={(e) => edit(p.part, (x) => ({ ...x, place: e.target.value as CardPlace }))}>
                    {CARD_PLACES.map((place) => (
                      <option key={place} value={place}>
                        {CARD_PLACE_LABELS[place]}
                      </option>
                    ))}
                  </select>
                ) : null}
                <Button type="button" size="sm" variant={f.renew ? "default" : "outline"} aria-pressed={!!f.renew} onClick={() => renew(p.part)}>
                  <RefreshCw className="size-4" /> {f.renew ? "New pictures: on" : "New pictures"}
                </Button>
                {(f.show === "circle" || f.show === "wall") && left < 2 && !f.renew ? <span className="text-xs text-amber-600">Needs 2 or more pictures; shows them beside the speaker instead.</span> : null}
                {(f.show === "stairs" || f.show === "column") && left < 2 && !f.renew ? <span className="text-xs text-amber-600">Needs 2 or more pictures; shows the one behind the head instead.</span> : null}
                {f.show === "full" && left > 0 ? <span className="text-muted-foreground text-xs">The clip covers the whole picture for a moment, then the person is back.</span> : null}
                {left === 0 && f.show !== "none" && !f.renew ? <span className="text-xs text-amber-600">All pictures left out: this part shows its words only.</span> : null}
                {isPlainCardFix(f) ? null : (
                  <Button type="button" size="sm" variant="ghost" onClick={() => edit(p.part, () => blank(p.part))}>
                    <RotateCcw className="size-4" /> Reset
                  </Button>
                )}
              </div>
              {f.renew ? (
                <label className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Look for (optional)</span>
                  <input
                    className={`${field} min-w-0 flex-1`}
                    maxLength={80}
                    value={f.search ?? ""}
                    placeholder={p.search ?? "e.g. air mattress bedroom"}
                    onChange={(e) => edit(p.part, (x) => ({ ...x, search: e.target.value }))}
                  />
                </label>
              ) : null}
              {f.renew ? (
                <p className="mt-2 text-xs text-amber-600">
                  The AI picks new pictures for this part when you apply (never ones already in this video; if none fits, the old ones stay). The preview shows where they will go, with the old pictures.
                </p>
              ) : null}
              {scene ? null : <p className="text-muted-foreground mt-2 text-xs">No preview yet: it comes with the next edit of this video.</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <Button type="submit" disabled={!changed || applying}>
        {applying ? "Applying…" : "Apply to video"}
      </Button>
    </form>
  );
}
