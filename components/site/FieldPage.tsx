"use client";
import type { Field } from "@/lib/site/site-data";
import { sceneById, scenes } from "@/lib/site/media";
import { PageHero, StepTimeline } from "./FeaturePage";
import { PlansDemo } from "./Demos";
import { CTASection } from "./Footer";
import { Reveal } from "./motion";
import { TwinVideo } from "./TwinVideo";

export function FieldPage({ field }: { field: Field }) {
  const words = field.headline.split(" ");
  const half = Math.ceil(words.length / 2);
  return (
    <>
      <PageHero eyebrow={`For ${field.name.toLowerCase()}`} title={[words.slice(0, half).join(" "), words.slice(half).join(" ")]} intro={field.body} scene={sceneById(field.scene)} />
      <section className="px-4 py-16">
        <div className="mx-auto max-w-6xl">
          <Reveal><h2 className="text-4xl font-bold tracking-display md:text-5xl">What your twin posts this week</h2></Reveal>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {field.topics.map((t, i) => (
              <Reveal key={t.title} delay={i * 100} className="overflow-hidden rounded-3xl border bg-card shadow-card">
                <TwinVideo scene={scenes[(i * 3 + field.slug.length) % scenes.length]!} className="aspect-[4/5] w-full rounded-none shadow-none" />
                <div className="p-5"><div className="text-sm font-semibold text-primary">{t.kind}</div><div className="mt-1 font-bold">{t.title}</div></div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <StepTimeline
        steps={[
          { title: "Record one clip", body: "About a minute on your phone or laptop. That's all the filming." },
          { title: `Written for ${field.name.toLowerCase()}`, body: "Topics, tone and rules for your field are built in." },
          { title: "Posted every week", body: "Autopilot fills your calendar and publishes with your approval." },
        ]}
        demo={<div className="scale-150"><PlansDemo /></div>}
      />
      <CTASection />
    </>
  );
}
