"use client";
import { useEffect, useRef, useState } from "react";
import type { Feature } from "@/lib/site/site-data";
import { sceneById, type Scene } from "@/lib/site/media";
import { demoBySlug } from "./Demos";
import { CTASection } from "./Footer";
import { Reveal } from "./motion";
import { PhoneFrame, TwinVideo } from "./TwinVideo";
import { SettingsCarousel } from "./Sections";

export function PageHero({ eyebrow, title, intro, scene }: { eyebrow: string; title: [string, string]; intro: string; scene: Scene }) {
  return (
    <section className="relative overflow-hidden px-4 pb-16 pt-14">
      <div className="pointer-events-none absolute inset-0 bg-glow" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <span className="inline-flex animate-fade-up rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary">{eyebrow}</span>
          <h1 className="mt-5 animate-fade-up text-5xl font-extrabold leading-[0.98] tracking-display md:text-7xl">
            {title[0]}<br /><span className="text-gradient-primary">{title[1]}</span>
          </h1>
          <p className="mt-6 max-w-xl animate-fade-up text-lg text-muted-foreground [animation-delay:120ms]">{intro}</p>
        </div>
        <div className="flex justify-center animate-fade-up [animation-delay:200ms]">
          <PhoneFrame className="h-[560px] w-[280px] animate-float">
            <TwinVideo scene={scene} className="h-full w-full rounded-none" showLabel={false} soundToggle priority />
          </PhoneFrame>
        </div>
      </div>
    </section>
  );
}

/** Sticky timeline: steps on the left light up as they scroll past, phone on the right. */
export function StepTimeline({ steps, demo }: { steps: { title: string; body: string }[]; demo: React.ReactNode }) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset["i"])); }),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <section className="px-4 py-20">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2">
        <div className="relative border-l-2 border-border pl-10">
          {steps.map((s, i) => (
            <div key={s.title} data-i={i} ref={(el) => { refs.current[i] = el; }} className="relative flex min-h-[55vh] flex-col justify-center">
              <span className={`absolute -left-[47px] h-3 w-3 rounded-full transition-all duration-500 ${i <= active ? "scale-125 bg-primary" : "bg-border"}`} />
              <h3 className={`text-4xl font-bold tracking-tight transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}>{s.title}</h3>
              <p className={`mt-3 text-lg text-muted-foreground transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}>{s.body}</p>
            </div>
          ))}
        </div>
        <div className="hidden lg:block">
          <div className="sticky top-28 flex h-[70vh] items-center justify-center rounded-[2.5rem] bg-linear-to-b from-primary-soft/70 to-transparent">{demo}</div>
        </div>
      </div>
    </section>
  );
}

export function FAQ({ items, title = "Questions" }: { items: { q: string; a: string }[]; title?: string }) {
  return (
    <section className="px-4 py-16">
      <div className="mx-auto max-w-3xl">
        <h2 className="text-4xl font-bold tracking-display">{title}</h2>
        <div className="mt-6 divide-y rounded-3xl border bg-card shadow-card">
          {items.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">{f.q}<span className="text-primary transition-transform group-open:rotate-45">+</span></summary>
              <p className="mt-2 text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const heroScene: Record<Feature["slug"], string> = {
  "ai-post-generator": "living", "ai-clone": "studio", "content-autopilot": "rooftop", "social-media-publishing": "villa", "social-media-analytics": "yacht", "quality-checks": "clinic",
};

export function FeaturePage({ feature }: { feature: Feature }) {
  const Demo = demoBySlug[feature.slug];
  return (
    <>
      <PageHero eyebrow={feature.soon ? `${feature.verb} · Soon` : feature.verb} title={feature.title} intro={feature.intro} scene={sceneById(heroScene[feature.slug])} />
      <StepTimeline steps={feature.steps} demo={<div className="scale-150"><Demo /></div>} />
      {feature.slug === "ai-clone" && <SettingsCarousel />}
      <Reveal><FAQ items={feature.faq} /></Reveal>
      <CTASection />
    </>
  );
}

export const pageHead = (title: string, description: string) => ({
  meta: [
    { title: `${title} — Twinly` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — Twinly` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ],
});
