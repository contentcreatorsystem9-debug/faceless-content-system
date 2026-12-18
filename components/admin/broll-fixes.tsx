"use client";

import { ImageOff, RefreshCw, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { BrollFix, FaceSettings } from "@/lib/template-edit";

// Re-edit box → "B-roll per scene" (owner, 19 Dec 2026: "jo scene pasand na aaye sirf uska B-roll
// badlo"), every template but Studio Pop (its Cards box does this). Per middle part: keep the clip,
// a new clip (the AI picks it, from the team's own words if they type some), or no clip (the template
// draws a design there). The rest of the video, the words and the music stay.

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;
type Broll = NonNullable<FaceSettings["broll"]>;
type Choice = "keep" | "new" | "none";

const field = "border-input bg-background rounded-md border px-2 py-1 text-sm";

export function BrollFixes({ videoId, broll, start }: { videoId: string; broll: Broll; start: Action }) {
  const [choice, setChoice] = useState<Record<number, Choice>>({});
  const [words, setWords] = useState<Record<number, string>>({});
  const [, action, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    announce({ tone: result.status === "ok" ? "done" : "failed", title: result.status === "ok" ? "B-roll applied" : "Not applied", text: result.message });
    return result;
  }, IDLE_REVISION);

  const fixes: BrollFix[] = broll.parts.flatMap((p) => {
    const c = choice[p.part] ?? "keep";
    if (c === "keep") return [];
    const typed = (words[p.part] ?? "").trim();
    return [{ part: p.part, action: c, ...(c === "new" && typed.length >= 2 ? { search: typed.slice(0, 80) } : {}) }];
  });
  // A new clip needs something to look for: the part's own search or the team's words.
  const missing = broll.parts.filter((p) => choice[p.part] === "new" && !p.search && (words[p.part] ?? "").trim().length < 2).map((p) => p.part);

  if (broll.parts.length === 0) return null;
  return (
    <form action={action} className="space-y-2 rounded-lg border p-3" aria-busy={applying}>
      <div>
        <h4 className="text-sm font-medium">B-roll per scene</h4>
        <p className="text-muted-foreground text-xs">
          Don&apos;t like one part&apos;s clip? Ask for a new one (the AI picks it, never one already in this video; type your own words if its search was wrong) or show no clip there (a design instead). Only those parts change; the words and the music stay. A new clip costs a few cents of AI. No HeyGen.
        </p>
      </div>
      <input type="hidden" name="video_id" value={videoId} />
      <input type="hidden" name="changes" value="[]" />
      <input type="hidden" name="comment" value="" />
      <input type="hidden" name="summary" value="B-roll per scene" />
      <input type="hidden" name="broll_change" value="1" />
      <input type="hidden" name="broll_fixes" value={JSON.stringify(fixes)} />

      <ul className="space-y-2">
        {broll.parts.map((p) => {
          const c = choice[p.part] ?? "keep";
          const set = (next: Choice) => setChoice((all) => ({ ...all, [p.part]: next }));
          return (
            <li key={p.part} className="flex gap-3 rounded-md border p-2">
              <div className={`relative h-24 w-14 shrink-0 overflow-hidden rounded-md border ${c !== "keep" ? "opacity-40" : ""}`}>
                {p.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- stock thumbnails from Pexels / Pixabay
                  <img src={p.picture.thumb} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-muted-foreground flex h-full items-center justify-center text-center text-[10px]">Design</span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground w-14 text-xs">Part {p.part}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{p.line}</span>
                </div>
                <p className="text-muted-foreground mt-1 text-xs">
                  {p.picture ? `Shows a ${p.picture.kind === "video" ? "video clip" : "photo"}` : "Shows a design (no clip)"}
                  {p.search ? `; searched for “${p.search}”` : ""}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label={`Part ${p.part} B-roll`}>
                  <Button type="button" size="sm" variant={c === "new" ? "default" : "outline"} aria-pressed={c === "new"} onClick={() => set(c === "new" ? "keep" : "new")}>
                    <RefreshCw className="size-4" /> {p.picture ? "New clip" : "Find a clip"}
                  </Button>
                  {p.picture ? (
                    <Button type="button" size="sm" variant={c === "none" ? "default" : "outline"} aria-pressed={c === "none"} onClick={() => set(c === "none" ? "keep" : "none")}>
                      <ImageOff className="size-4" /> No clip here
                    </Button>
                  ) : null}
                  {c === "keep" ? null : (
                    <Button type="button" size="sm" variant="ghost" onClick={() => set("keep")}>
                      <RotateCcw className="size-4" /> Keep as it is
                    </Button>
                  )}
                </div>
                {c === "new" ? (
                  <label className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Look for (optional)</span>
                    <input
                      className={`${field} min-w-0 flex-1`}
                      maxLength={80}
                      value={words[p.part] ?? ""}
                      placeholder={p.search ?? "e.g. air mattress bedroom"}
                      onChange={(e) => setWords((all) => ({ ...all, [p.part]: e.target.value }))}
                    />
                  </label>
                ) : null}
                {c === "none" ? <p className="mt-2 text-xs text-amber-600">This part will show the template&apos;s design instead of a clip.</p> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 ? <p className="text-xs text-amber-600">Write what to look for in part {missing.join(", ")}.</p> : null}
      <Button type="submit" disabled={fixes.length === 0 || missing.length > 0 || applying}>
        {applying ? "Applying…" : "Apply to video"}
      </Button>
    </form>
  );
}
