import { Check, Clock3, Loader2, X } from "lucide-react";
import type { Progress } from "@/lib/progress";

// The progress bar with its steps (full), or one thin bar with a line of text (compact, in tables).

const TONE = {
  running: { bar: "bg-primary", text: "text-primary" },
  waiting: { bar: "bg-amber-500", text: "text-amber-700 dark:text-amber-300" },
  done: { bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300" },
  failed: { bar: "bg-destructive", text: "text-destructive" },
} as const;

const percent = (p: Progress) => p.percent ?? Math.round(((p.state === "done" ? p.steps.length : p.current + 0.5) / p.steps.length) * 100);

function Icon({ state, className = "size-4" }: { state: Progress["state"]; className?: string }) {
  if (state === "running") return <Loader2 className={`${className} animate-spin`} aria-hidden />;
  if (state === "waiting") return <Clock3 className={className} aria-hidden />;
  if (state === "failed") return <X className={className} aria-hidden />;
  return <Check className={className} aria-hidden />;
}

export function ProgressSteps({ progress, title }: { progress: Progress; title?: string }) {
  const tone = TONE[progress.state];
  return (
    <div className="bg-card rounded-2xl border p-4">
      {title ? <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</p> : null}
      <p className={`mt-1 flex items-center gap-2 text-sm font-semibold ${tone.text}`} role="status">
        <Icon state={progress.state} /> {progress.headline}
      </p>
      <div className="bg-muted mt-3 h-2 overflow-hidden rounded-full" role="progressbar" aria-valuenow={percent(progress)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all duration-700 ${tone.bar} ${progress.state === "running" ? "animate-pulse" : ""}`} style={{ width: `${percent(progress)}%` }} />
      </div>
      <ol className="mt-3 grid gap-1.5 text-xs sm:grid-cols-5">
        {progress.steps.map((step, i) => {
          const passed = i < progress.current || progress.state === "done";
          const here = i === progress.current && progress.state !== "done";
          return (
            <li key={step} className={`flex items-center gap-1.5 ${here ? `font-semibold ${tone.text}` : passed ? "text-foreground" : "text-muted-foreground"}`}>
              {passed ? <Check className="size-3.5 shrink-0 text-emerald-600" aria-hidden /> : here ? <Icon state={progress.state} className="size-3.5 shrink-0" /> : <span className="size-3.5 shrink-0 rounded-full border" aria-hidden />}
              {step}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function ProgressLine({ progress }: { progress: Progress }) {
  const tone = TONE[progress.state];
  return (
    <div className="mt-2 w-full max-w-[220px] min-w-[130px]">
      <div className="bg-muted h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuenow={percent(progress)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all duration-700 ${tone.bar} ${progress.state === "running" ? "animate-pulse" : ""}`} style={{ width: `${percent(progress)}%` }} />
      </div>
      <p className={`mt-1 flex items-start gap-1 text-[11px] leading-snug whitespace-normal ${tone.text}`}>
        <Icon state={progress.state} className="mt-px size-3 shrink-0" /> {progress.headline}
      </p>
    </div>
  );
}
