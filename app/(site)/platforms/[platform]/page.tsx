import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { PageHero } from "@/components/site/FeaturePage";
import { PublishesDemo } from "@/components/site/Demos";
import { CTASection } from "@/components/site/Footer";
import { Reveal } from "@/components/site/motion";
import { TwinVideo } from "@/components/site/TwinVideo";
import { platformMetadata } from "@/lib/site/page-meta";
import { platforms } from "@/lib/site/site-data";
import { scenes } from "@/lib/site/media";


export function generateStaticParams(): { platform: string }[] {
  return platforms.map((p) => ({ platform: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  return platformMetadata(platform);
}

export default async function PlatformPage({ params }: { params: Promise<{ platform: string }> }) {
  const { platform: slug } = await params;
  const platform = platforms.find((p) => p.slug === slug);
  if (!platform) notFound();
  const i = platforms.findIndex((p) => p.slug === platform.slug);
  return (
    <>
      <PageHero eyebrow={platform.name} title={[`Twinly for`, `${platform.name}.`]} intro={platform.tagline} scene={scenes[i % scenes.length]!} />
      <section className="px-4 py-16">
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
          <Reveal>
            <h2 className="text-4xl font-bold tracking-display md:text-5xl">Shaped for {platform.name}.</h2>
            <p className="mt-3 text-lg text-muted-foreground">{platform.format}, cut to fit how people read there.</p>
            <ul className="mt-6 space-y-3">
              {platform.tips.map((t) => <li key={t} className="flex items-center gap-3 font-medium"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary-soft text-primary"><Check className="h-3.5 w-3.5" /></span>{t}</li>)}
            </ul>
          </Reveal>
          <Reveal className="flex justify-center rounded-[2.5rem] bg-linear-to-b from-primary-soft/70 to-transparent py-16"><div className="scale-150"><PublishesDemo /></div></Reveal>
        </div>
      </section>
      <section className="px-4 py-16">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 md:grid-cols-4">
          {scenes.slice(0, 4).map((s, k) => <Reveal key={s.id} delay={k * 80}><TwinVideo scene={s} className="aspect-[9/16] w-full" /></Reveal>)}
        </div>
      </section>
      <CTASection />
    </>
  );
}
