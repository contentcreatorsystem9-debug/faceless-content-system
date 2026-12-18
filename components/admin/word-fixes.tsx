"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { PreviewPair, previewCardList, previewWord } from "@/components/admin/scene-preview";
import { Button } from "@/components/ui/button";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { FaceSettings } from "@/lib/template-edit";
import { WORD_FIX_LIMITS, WORD_PLACE_LABELS, WORD_PLACES, type WordFix, type WordPlace } from "@/lib/word-fix";

// Re-edit box → "Words on screen" (owner, 18 Dec 2026): when a big word of a Studio Pop video sits
// badly (mostly behind the head, off the edge, too small), the team fixes it here by hand: where it
// goes (behind / in front of the person, above the head, on the chest), arrows to move it, bigger /
// smaller, or remove it. The video is drawn again with the same clips and music: no AI, no HeyGen.

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;
type Words = NonNullable<FaceSettings["words"]>;

const field = "border-input bg-background rounded-md border px-2 py-1 text-sm";
const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const blank = (part: number): WordFix => ({ part, place: "auto", size: 1, dx: 0, dy: 0, hide: false });
const isBlank = (f: WordFix) => !f.hide && f.place === "auto" && f.size === 1 && f.dx === 0 && f.dy === 0;
const same = (a: WordFix, b: WordFix) => a.hide === b.hide && a.place === b.place && a.size === b.size && a.dx === b.dx && a.dy === b.dy;

export function WordFixes({ videoId, words, start, previews = [], cards = null }: { videoId: string; words: Words; start: Action; previews?: FaceSettings["previews"]; cards?: FaceSettings["cards"] }) {
  const saved = (part: number) => words.fixes.find((f) => f.part === part) ?? blank(part);
  // The live preview: the scene of each part with its word where it would go (cards as they are now).
  const sceneOf = (part: number) => previews.find((v) => v.part === part);
  const picturesOf = (part: number) => cards?.parts.find((c) => c.part === part)?.pictures ?? [];
  const cardFixOf = (part: number) => cards?.fixes.find((c) => c.part === part);
  const [fixes, setFixes] = useState<WordFix[]>(() => words.parts.map((p) => saved(p.part)));
  const changed = fixes.some((f) => !same(f, saved(f.part)));
  const [, action, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    announce({ tone: result.status === "ok" ? "done" : "failed", title: result.status === "ok" ? "Words applied" : "Not applied", text: result.message });
    return result;
  }, IDLE_REVISION);

  const edit = (part: number, change: (f: WordFix) => WordFix) => setFixes((all) => all.map((f) => (f.part === part ? change(f) : f)));
  const step = WORD_FIX_LIMITS.move_step;
  const move = (part: number, dx: number, dy: number) =>
    edit(part, (f) => ({
      ...f,
      dx: clamp(f.dx + dx, -WORD_FIX_LIMITS.move_max, WORD_FIX_LIMITS.move_max),
      dy: clamp(f.dy + dy, -WORD_FIX_LIMITS.move_max, WORD_FIX_LIMITS.move_max),
    }));
  const size = (part: number, d: number) => edit(part, (f) => ({ ...f, size: clamp(round1(f.size + d), WORD_FIX_LIMITS.size_min, WORD_FIX_LIMITS.size_max) }));

  if (words.parts.length === 0) return null;
  return (
    <form action={action} className="space-y-2 rounded-lg border p-3" aria-busy={applying}>
      <div>
        <h4 className="text-sm font-medium">Words on screen</h4>
        <p className="text-muted-foreground text-xs">
          A big word is hidden behind the head, cut at the edge, or too small? Fix it here and watch the picture beside it change. When it looks right, apply: the video is drawn again with the same clips and music. Free: no AI, no HeyGen.
        </p>
      </div>
      <input type="hidden" name="video_id" value={videoId} />
      <input type="hidden" name="changes" value="[]" />
      <input type="hidden" name="comment" value="" />
      <input type="hidden" name="summary" value="Words on screen" />
      <input type="hidden" name="word_change" value="1" />
      <input type="hidden" name="word_fixes" value={JSON.stringify(fixes.filter((f) => !isBlank(f)))} />

      <ul className="space-y-2">
        {words.parts.map((p) => {
          const f = fixes.find((x) => x.part === p.part) ?? blank(p.part);
          const scene = sceneOf(p.part);
          const sceneCards = scene ? previewCardList(scene, cardFixOf(p.part), picturesOf(p.part)) : [];
          return (
            <li key={p.part} className="flex flex-col gap-3 rounded-md border p-2 sm:flex-row">
              {scene ? (
                <PreviewPair
                  preview={scene}
                  now={{ word: previewWord(scene, saved(p.part)), cards: sceneCards }}
                  after={{ word: previewWord(scene, f), cards: sceneCards }}
                  changed={!same(f, saved(p.part))}
                />
              ) : null}
              <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground w-14 text-xs">Part {p.part}</span>
                <span className={`font-semibold ${f.hide ? "text-muted-foreground line-through" : ""}`}>{p.text}</span>
                {/* What the system chose by itself (owner, 18 Dec 2026: "hamein kya pata kaise place kiya"). */}
                <span className="text-muted-foreground text-xs">System put it: {p.placed ? WORD_PLACE_LABELS[p.placed].toLowerCase() : "not known yet (shown after the next edit)"}</span>
                <label className="ml-auto flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={f.hide} onChange={(e) => edit(p.part, (x) => ({ ...x, hide: e.target.checked }))} />
                  Remove this word
                </label>
              </div>
              {f.hide ? null : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select aria-label={`Where ${p.text} goes`} className={field} value={f.place} onChange={(e) => edit(p.part, (x) => ({ ...x, place: e.target.value as WordPlace }))}>
                    {WORD_PLACES.map((place) => (
                      <option key={place} value={place}>
                        {place === "auto" ? (p.placed ? `Keep the system's choice (${WORD_PLACE_LABELS[p.placed].toLowerCase()})` : "Keep the system's choice") : WORD_PLACE_LABELS[place]}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1" aria-label="Move">
                    <Button type="button" size="icon" variant="outline" aria-label="Move left" onClick={() => move(p.part, -step, 0)}><ArrowLeft className="size-4" /></Button>
                    <Button type="button" size="icon" variant="outline" aria-label="Move up" onClick={() => move(p.part, 0, -step)}><ArrowUp className="size-4" /></Button>
                    <Button type="button" size="icon" variant="outline" aria-label="Move down" onClick={() => move(p.part, 0, step)}><ArrowDown className="size-4" /></Button>
                    <Button type="button" size="icon" variant="outline" aria-label="Move right" onClick={() => move(p.part, step, 0)}><ArrowRight className="size-4" /></Button>
                  </div>
                  <div className="flex items-center gap-1" aria-label="Size">
                    <Button type="button" size="icon" variant="outline" aria-label="Smaller" onClick={() => size(p.part, -WORD_FIX_LIMITS.size_step)}><Minus className="size-4" /></Button>
                    <span className="w-12 text-center text-xs">{Math.round(f.size * 100)}%</span>
                    <Button type="button" size="icon" variant="outline" aria-label="Bigger" onClick={() => size(p.part, WORD_FIX_LIMITS.size_step)}><Plus className="size-4" /></Button>
                  </div>
                  {isBlank(f) ? null : (
                    <Button type="button" size="sm" variant="ghost" onClick={() => edit(p.part, () => blank(p.part))}>
                      <RotateCcw className="size-4" /> Reset
                    </Button>
                  )}
                  {f.dx !== 0 || f.dy !== 0 ? <span className="text-muted-foreground text-xs">moved {f.dx > 0 ? "right" : "left"} {Math.abs(f.dx)}, {f.dy > 0 ? "down" : "up"} {Math.abs(f.dy)}</span> : null}
                </div>
              )}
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
