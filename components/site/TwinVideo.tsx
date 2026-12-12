"use client";
import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { people, type Scene } from "@/lib/site/media";
import { useMotion, useTicker } from "./motion";

type Props = {
  scene: Scene;
  className?: string;
  showLabel?: boolean;
  showBadge?: boolean;
  showCaption?: boolean;
  soundToggle?: boolean;
  priority?: boolean;
  /** The dark fade at the bottom (off for finished videos: their own captions sit there). */
  shade?: boolean;
  /** Called when the clip ends; the clip then plays once instead of looping. */
  onEnded?: () => void;
};

/** Vertical "AI twin video" tile: plays the clip when visible, otherwise a slow zoom on the still. */
export function TwinVideo({ scene, className = "", showLabel = true, showBadge = true, showCaption = false, soundToggle = false, priority = false, shade = true, onEnded }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(priority);
  // Loads a little before it scrolls in, and stays loaded after it leaves (only paused), so a
  // moving wall never throws the clip away and downloads it again.
  const [loaded, setLoaded] = useState(priority);
  const [muted, setMuted] = useState(true);
  const { paused } = useMotion();
  const tick = useTicker(900, visible && showCaption);
  const word = tick % 2;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { rootMargin: "50px" });
    const near = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        setLoaded(true);
        near.disconnect();
      }
    }, { rootMargin: "500px" });
    io.observe(el);
    near.observe(el);
    return () => {
      io.disconnect();
      near.disconnect();
    };
  }, []);

  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    if (visible && !paused) void v.play().catch(() => {});
    else v.pause();
  }, [visible, paused]);

  return (
    <div ref={ref} className={`group relative overflow-hidden rounded-3xl bg-muted shadow-card ${className}`}>
      {scene.video && loaded ? (
        <video
          ref={vid}
          src={scene.video}
          poster={scene.poster}
          muted={muted}
          loop={!onEnded}
          onEnded={onEnded}
          playsInline
          preload="auto"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <img
          src={scene.poster}
          alt={`AI twin in ${scene.long}`}
          loading={priority ? "eager" : "lazy"}
          className={`absolute inset-0 h-full w-full object-cover ${scene.video ? "" : "animate-kenburns"}`}
        />
      )}
      {shade && <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-transparent via-transparent to-ink/40" />}
      {showLabel && (
        <span className="absolute left-3 top-3 rounded-full bg-card/95 px-2.5 py-1 text-[11px] font-semibold text-card-foreground">
          {scene.label}
        </span>
      )}
      {showCaption && (
        <div className="absolute inset-x-0 bottom-[22%] flex justify-center gap-1.5 text-sm caption-text sm:text-base">
          <span key={`a${tick}`} className={`animate-word-pop ${word === 0 ? "text-caption" : "text-primary-foreground"}`}>{scene.caption[0]}</span>
          <span key={`b${tick}`} className={`animate-word-pop ${word === 1 ? "text-caption" : "text-primary-foreground"}`}>{scene.caption[1]}</span>
        </div>
      )}
      {showBadge && (
        <span className="absolute bottom-3 left-3 rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-semibold text-primary-foreground dark:bg-background/80 dark:text-foreground">
          AI twin video
        </span>
      )}
      {soundToggle && scene.video && (
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-ink/80 px-3 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          {muted ? "Tap for sound" : "Sound on"}
        </button>
      )}
    </div>
  );
}

export function PhoneFrame({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative rounded-[2.6rem] border-[6px] border-ink bg-ink p-0 shadow-card ${className}`}>
      <div className="absolute left-1/2 top-2 z-20 h-5 w-24 -translate-x-1/2 rounded-full bg-ink" />
      <div className="absolute left-5 top-2 z-20 text-[10px] font-semibold text-primary-foreground">9:41</div>
      <div className="relative h-full w-full overflow-hidden rounded-[2.1rem] bg-card">{children}</div>
    </div>
  );
}

/** A phone that plays the sample people one after another (each clip to its end), with dots to pick one. */
export function PeopleReel({ phoneClassName = "", start = 0, priority = false, ids }: { phoneClassName?: string; start?: number; priority?: boolean; ids?: string[] }) {
  const list = ids ? people.filter((p) => ids.includes(p.id)) : people;
  const [i, setI] = useState(start % list.length);
  const s = list[i]!;
  return (
    <div className="flex flex-col items-center">
      <PhoneFrame className={phoneClassName}>
        <div key={s.id} className="h-full w-full animate-fade-up">
          <TwinVideo scene={s} className="h-full w-full rounded-none" showLabel={false} showCaption={false} soundToggle priority={priority} onEnded={() => setI((x) => (x + 1) % list.length)} />
        </div>
      </PhoneFrame>
      <div className="mt-4 flex gap-1.5">
        {list.map((p, k) => (
          <button key={p.id} type="button" aria-label={`Play the ${p.label.toLowerCase()} sample`} aria-pressed={k === i} onClick={() => setI(k)} className={`h-2 rounded-full transition-all ${k === i ? "w-6 bg-primary" : "w-2 bg-border hover:bg-muted-foreground"}`} />
        ))}
      </div>
      <p className="mt-3 max-w-xs text-center text-sm text-muted-foreground">Sample: {s.long}. Made by an AI twin, from one short clip.</p>
    </div>
  );
}
