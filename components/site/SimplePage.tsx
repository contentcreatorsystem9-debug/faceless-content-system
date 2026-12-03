"use client";
import type { ReactNode } from "react";
import { CTASection } from "./Footer";

export function SimplePage({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return (
    <>
      <section className="relative px-4 pb-10 pt-16 text-center">
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <span className="relative inline-flex rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary">{eyebrow}</span>
        <h1 className="relative mt-5 animate-fade-up text-5xl font-extrabold tracking-display md:text-7xl">{title}</h1>
        <p className="relative mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">{intro}</p>
      </section>
      <div className="mx-auto max-w-5xl px-4 pb-10">{children}</div>
      <CTASection />
    </>
  );
}
