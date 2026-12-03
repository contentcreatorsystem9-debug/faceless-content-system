"use client";
import { ArrowRight, Check, TrendingDown, TrendingUp, Repeat2 } from "lucide-react";
import { useTicker } from "./motion";
import { sceneById } from "@/lib/site/media";

const LINE = "The one question I ask every new client: what would make this year feel like a win to you?";

export function WritesDemo() {
  const tick = useTicker(55);
  const len = tick % (LINE.length + 40);
  return (
    <div className="w-full max-w-[230px] rounded-2xl border bg-card p-3.5 shadow-card">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary">M</span>
        <div><div className="text-xs font-semibold leading-tight">Maya</div><div className="text-[10px] text-muted-foreground">In her voice</div></div>
      </div>
      <p className="mt-2.5 min-h-[72px] text-[12px] leading-snug text-foreground">
        {LINE.slice(0, Math.min(len, LINE.length))}
        <span className="ml-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 animate-blink bg-primary" />
      </p>
    </div>
  );
}

export function FilmsDemo() {
  const s = sceneById("rooftop");
  const st = sceneById("living");
  return (
    <div className="relative flex items-center gap-2">
      <div className="h-32 w-16 -rotate-6 overflow-hidden rounded-2xl border-4 border-ink shadow-card">
        <img src={st.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
      </div>
      <ArrowRight className="h-4 w-4 animate-pulse text-primary" />
      <div className="relative h-36 w-20 rotate-3 overflow-hidden rounded-2xl shadow-card animate-float">
        <img src={s.poster} alt="" loading="lazy" className="h-full w-full animate-kenburns object-cover" />
        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/70 px-1.5 py-0.5 text-[8px] font-semibold text-primary-foreground">AI twin</span>
      </div>
      <span className="absolute -bottom-5 left-0 rotate-[-4deg] rounded-full border bg-card px-2 py-0.5 text-[9px] text-muted-foreground">Her one take</span>
    </div>
  );
}

const WEEK = [
  { d: "Mon", t: "Your calendar is your strategy", twin: true },
  { d: "Tue", t: "My four steps for your first 90 days", twin: false },
  { d: "Wed", t: "Ten years in: what I'd tell myself", twin: false },
  { d: "Thu", t: "The one question I ask every new client", twin: true },
  { d: "Fri", t: "5 questions to ask before you hire a coach", twin: false },
];

export function PlansDemo() {
  const tick = useTicker(900);
  const filled = (tick % (WEEK.length + 3)) + 1;
  const thumb = sceneById("studio").poster;
  return (
    <div className="w-full max-w-[220px] rounded-2xl border bg-card p-3 shadow-card">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold">This week</span>
        <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-semibold text-primary">● Autopilot on</span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {WEEK.map((w, i) => (
          <li key={w.d} className="grid grid-cols-[26px_minmax(0,1fr)] items-center gap-1.5">
            <span className="font-mono text-[9px] text-muted-foreground">{w.d}</span>
            {i < filled ? (
              <div className="flex min-w-0 animate-fade-up items-center gap-1.5">
                {w.twin ? <img src={thumb} alt="" className="h-6 w-5 shrink-0 rounded object-cover" /> : <span className="h-6 w-5 shrink-0 rounded bg-muted" />}
                <span className="truncate text-[10px] font-medium">{w.t}</span>
              </div>
            ) : (
              <div className="h-6 rounded border border-dashed" />
            )}
          </li>
        ))}
        <li className="grid grid-cols-[26px_minmax(0,1fr)] items-center gap-1.5"><span className="font-mono text-[9px] text-muted-foreground">S/S</span><span className="w-fit rounded-full bg-muted px-2 text-[9px] text-muted-foreground">Off</span></li>
      </ul>
    </div>
  );
}

const NETS = [
  { n: "in", t: "15:00" }, { n: "X", t: "15:00" }, { n: "♪", t: "15:00" }, { n: "f", t: "18:00" }, { n: "◎", t: "19:00" },
];

export function PublishesDemo() {
  const tick = useTicker(700);
  const done = tick % (NETS.length + 3);
  const thumb = sceneById("studio").poster;
  return (
    <div className="w-full max-w-[230px]">
      <div className="flex gap-2 rounded-2xl border bg-card p-2 shadow-card">
        <img src={thumb} alt="" className="h-14 w-11 rounded-lg object-cover" />
        <div className="min-w-0"><div className="text-[10px] font-semibold text-primary">Tue</div><p className="line-clamp-2 text-[11px] font-medium">The one question I ask every new client</p></div>
      </div>
      <svg viewBox="0 0 230 30" className="h-6 w-full text-primary/50" fill="none" stroke="currentColor"><path d="M115 0 V10 M115 10 C115 22 23 14 23 30 M115 10 C115 22 69 14 69 30 M115 10 V30 M115 10 C115 22 161 14 161 30 M115 10 C115 22 207 14 207 30" /></svg>
      <div className="grid grid-cols-5 gap-1">
        {NETS.map((x, i) => (
          <div key={x.n} className="flex flex-col items-center">
            <div className="relative grid h-8 w-8 place-items-center rounded-lg bg-ink text-[11px] font-bold text-ink-foreground">
              {x.n}
              {i < done && <span className="absolute -right-1 -top-1 grid h-3.5 w-3.5 animate-pop-in place-items-center rounded-full bg-success"><Check className="h-2.5 w-2.5 text-primary-foreground" /></span>}
            </div>
            <span className="mt-1 font-mono text-[9px]">{x.t}</span>
            <span className={`text-[8px] font-semibold ${i < done ? "text-success" : "text-muted-foreground"}`}>{i < done ? "Posted" : "Queued"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LearnsDemo() {
  const tick = useTicker(4000);
  return (
    <div className="w-full max-w-[220px] rounded-2xl border bg-card p-3 shadow-card">
      <div className="text-[11px] font-semibold">📈 Sunday review</div>
      <svg key={tick} viewBox="0 0 200 50" className="mt-2 h-12 w-full text-primary" fill="none" stroke="currentColor" strokeWidth="2">
        <path className="animate-draw" d="M0 42 C30 40 40 30 60 34 S100 20 120 22 S160 8 200 6" />
      </svg>
      <ul className="mt-2 space-y-1.5 text-[10px] font-medium">
        <li className="flex items-center gap-1.5"><TrendingUp className="h-3 w-3 text-success" /> Leadership more often</li>
        <li className="flex items-center gap-1.5"><TrendingDown className="h-3 w-3 text-destructive" /> Hiring less often</li>
        <li className="flex items-center gap-1.5"><Repeat2 className="h-3 w-3 text-primary" /> The video moves to Thursday</li>
      </ul>
    </div>
  );
}

const CHECKS = ["Script", "Names", "Sound", "File", "Face", "Person"];

export function QualityDemo() {
  const tick = useTicker(800);
  const done = tick % (CHECKS.length + 3);
  return (
    <div className="w-full max-w-[220px] rounded-2xl border bg-card p-3 shadow-card">
      <div className="text-[11px] font-semibold">Before it reaches you</div>
      <ul className="mt-2 space-y-1.5">
        {CHECKS.map((c, i) => (
          <li key={c} className="flex items-center justify-between text-[11px] font-medium">
            <span className={i < done ? "text-foreground" : "text-muted-foreground"}>{c}</span>
            {i < done ? <span className="grid h-4 w-4 animate-pop-in place-items-center rounded-full bg-success"><Check className="h-2.5 w-2.5 text-primary-foreground" /></span> : <span className="h-4 w-4 rounded-full border border-dashed" />}
          </li>
        ))}
      </ul>
      <div className={`mt-2 rounded-full px-2 py-0.5 text-center text-[10px] font-semibold transition-all ${done >= CHECKS.length ? "bg-primary-soft text-primary" : "bg-muted text-muted-foreground"}`}>{done >= CHECKS.length ? "Passed: ready for you" : "Checking…"}</div>
    </div>
  );
}

export const demoBySlug = {
  "ai-post-generator": WritesDemo,
  "ai-clone": FilmsDemo,
  "content-autopilot": PlansDemo,
  "social-media-publishing": PublishesDemo,
  "social-media-analytics": LearnsDemo,
  "quality-checks": QualityDemo,
} as const;
