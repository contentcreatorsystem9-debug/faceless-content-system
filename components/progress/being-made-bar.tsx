import { Loader2 } from "lucide-react";
import { CancelEditButton } from "@/components/progress/cancel-edit-button";
import type { Progress } from "@/lib/progress";

// The progress of every video being made or re-edited, in one strip that stays at the TOP of the
// admin page while scrolling (owner, 2 Dec 2026). It sits just under the sticky top bar.

export function BeingMadeBar({ videos }: { videos: { id: string; title: string; progress: Progress; cancel?: "upload" | "video" }[] }) {
  if (videos.length === 0) return null;
  return (
    <section aria-label="Being made now" className="bg-card/95 border-primary/40 sticky top-[72px] z-[9] max-h-56 space-y-3 overflow-y-auto rounded-2xl border-2 p-4 shadow-lg backdrop-blur">
      <h2 className="text-sm font-semibold">Being made now ({videos.length})</h2>
      {videos.map(({ id, title, progress, cancel }) => {
        const percent = progress.percent ?? 5;
        return (
          <div key={id} className="space-y-1">
            <p className="flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <Loader2 className="text-primary size-4 shrink-0 animate-spin" aria-hidden />
                <span className="truncate font-medium">{title}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-primary font-semibold">{percent}%</span>
                {cancel ? <CancelEditButton kind={cancel} id={id} title={title} /> : null}
              </span>
            </p>
            <div className="bg-muted h-2.5 overflow-hidden rounded-full" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-pink-400 transition-all duration-700" style={{ width: `${percent}%` }} />
            </div>
            <p className="text-muted-foreground text-xs">{progress.headline}</p>
          </div>
        );
      })}
    </section>
  );
}
