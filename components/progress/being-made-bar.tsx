import { Hourglass, Loader2 } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { CancelEditButton } from "@/components/progress/cancel-edit-button";
import type { Progress } from "@/lib/progress";

// The progress of every video being made or re-edited, in one strip that stays at the TOP of the
// admin page while scrolling (owner, 2 Dec 2026). It sits just under the sticky top bar.
// A video that waits for a PERSON (e.g. in Choose B-roll) is listed apart, without a spinner or a
// percent, with a link to where to act (7 Dec 2026).

type Item = { id: string; title: string; progress: Progress; cancel?: "upload" | "video" };

export function BeingMadeBar({ videos }: { videos: Item[] }) {
  if (videos.length === 0) return null;
  const making = videos.filter((v) => v.progress.state !== "waiting");
  const waiting = videos.filter((v) => v.progress.state === "waiting");
  return (
    <section aria-label="Being made now" className="bg-card/95 border-primary/40 sticky top-[72px] z-[9] max-h-56 space-y-3 overflow-y-auto rounded-2xl border-2 p-4 shadow-lg backdrop-blur">
      {making.length > 0 ? <h2 className="text-sm font-semibold">Being made now ({making.length})</h2> : null}
      {making.map(({ id, title, progress, cancel }) => {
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
      {waiting.length > 0 ? <h2 className="text-sm font-semibold">Waiting for you ({waiting.length})</h2> : null}
      {waiting.map(({ id, title, progress }) => (
        <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
          <span className="flex min-w-0 items-center gap-2">
            <Hourglass className="size-4 shrink-0 text-amber-600" aria-hidden />
            <span className="min-w-0">
              <span className="block truncate font-medium">{title}</span>
              <span className="block text-xs opacity-80">{progress.headline}</span>
            </span>
          </span>
          {progress.link ? (
            <Link href={progress.link.href as Route} className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600">
              {progress.link.label} →
            </Link>
          ) : null}
        </div>
      ))}
    </section>
  );
}
