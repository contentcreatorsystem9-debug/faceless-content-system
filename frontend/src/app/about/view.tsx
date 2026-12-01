"use client";
import { SimplePage } from "@/components/site/SimplePage";
import { Reveal } from "@/components/site/motion";


function About() {
  return (
    <SimplePage eyebrow="About" title="Built for people who'd rather work than film." intro="Twinly exists because the experts people should hear from are usually too busy to post.">
      <div className="grid gap-5 md:grid-cols-3">
        {[["Why", "Consistency wins on social, and doing it by hand is why most people lose it."], ["How", "One honest recording, your own words, and an AI twin that only posts with your yes."], ["Who", "A small team building tools for experts who would rather work than film."]].map(([t, b], i) => (
          <Reveal key={t} delay={i * 100} className="rounded-3xl border bg-card p-7 shadow-card"><h2 className="text-2xl font-bold">{t}</h2><p className="mt-2 text-muted-foreground">{b}</p></Reveal>
        ))}
      </div>
    </SimplePage>
  );
}

const Page = About;
export default Page;
