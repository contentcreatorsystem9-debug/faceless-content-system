"use client";
/* The landing copy intentionally contains natural apostrophes and quotation marks. */
/* eslint-disable react/no-unescaped-entities */
import { Link } from "./AppLink";
import { ArrowRight, Pause, Play, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { homeFeatures, fields, platforms } from "@/lib/site/site-data";
import { scenes, sceneById } from "@/lib/site/media";
import { demoBySlug } from "./Demos";
import { Reveal, useMotion, useTicker } from "./motion";
import { PhoneFrame, TwinVideo } from "./TwinVideo";

export function Hero() {
  const { paused, toggle } = useMotion();
  return (
    <section className="relative overflow-hidden px-4 pb-10 pt-14 text-center md:pt-20">
      <div className="pointer-events-none absolute inset-0 bg-glow" />
      <div className="relative mx-auto max-w-6xl">
        <h1 className="animate-fade-up text-6xl font-extrabold leading-[0.95] tracking-display text-foreground md:text-8xl lg:text-[7rem]">
          Film once.<br />Show up every week.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl animate-fade-up text-lg text-muted-foreground [animation-delay:120ms] md:text-xl">
          Record one clip of about a minute on your phone or laptop. Twinly writes in your voice, films your AI twin, checks every video and keeps your weeks planned. Publishing to six networks and a weekly review are coming soon.
        </p>
        <div className="mt-8 flex animate-fade-up flex-wrap items-center justify-center gap-3 [animation-delay:240ms]">
          <Link to="/early-access" className="group inline-flex items-center gap-2 rounded-full bg-gradient-primary px-7 py-3.5 font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
            Get early access <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
          <button type="button" onClick={toggle} className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-medium text-muted-foreground shadow-card hover:text-foreground">
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />} {paused ? "Play motion" : "Pause motion"}
          </button>
        </div>
      </div>
    </section>
  );
}

export function FeatureCards() {
  return (
    <section className="px-4 pb-24">
      <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {homeFeatures.map((f, i) => {
          const Demo = demoBySlug[f.slug];
          return (
            <Reveal key={f.slug} delay={i * 90}>
              <Link to={`/${f.slug}` as never} className="group flex h-full flex-col overflow-hidden rounded-3xl border bg-card shadow-card transition-all duration-300 hover:-translate-y-1.5">
                <div className="grid h-60 place-items-center bg-linear-to-b from-primary-soft/60 to-card px-4">
                  <Demo />
                </div>
                <div className="flex-1 border-t p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-2xl font-bold tracking-tight">{f.verb}{f.soon && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold tracking-normal text-primary">Soon</span>}</h3>
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-primary transition-transform group-hover:translate-x-1"><ArrowRight className="h-4 w-4" /></span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{f.short}</p>
                </div>
              </Link>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

const SCRIPT = "Hey, it's me, recording the clip that builds my digital twin. This is exactly how I look, sound and talk when I'm sharing something I genuinely care about.";

function RecordPhone() {
  const tick = useTicker(1000);
  const sec = (tick % 90) + 1;
  const words = SCRIPT.split(" ");
  const shown = Math.min(words.length, Math.floor(sec * 1.4));
  return (
    <PhoneFrame className="h-[560px] w-[280px]">
      <div className="flex h-full flex-col items-center px-4 pt-10 text-center">
        <div className="grid h-9 w-9 place-items-center rounded-full bg-primary-soft text-primary">🎬</div>
        <div className="mt-2 text-base font-semibold">Record your twin clip</div>
        <p className="mt-1 text-[10px] text-muted-foreground">Read the short script while looking at the camera. Good light, and speak like you're talking to a friend.</p>
        <div className="relative mt-3 h-[300px] w-full overflow-hidden rounded-2xl">
          <img src={sceneById("living").poster} alt="Recording a clip" className="h-full w-full object-cover" loading="lazy" />
          <div className="absolute inset-0 bg-ink/40" />
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-ink/70 px-2 py-0.5 text-[10px] text-primary-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive" />{sec}s / 90s</span>
          <p className="absolute inset-x-3 bottom-4 text-left text-[11px] font-medium leading-snug text-primary-foreground/50">
            {words.map((w, i) => <span key={i} className={i < shown ? "text-primary-foreground" : ""}>{w} </span>)}
          </p>
        </div>
        <button type="button" className="mt-3 inline-flex animate-pulse-ring items-center gap-1.5 rounded-full bg-destructive px-4 py-1.5 text-xs font-semibold text-destructive-foreground">■ Stop · {90 - sec}s left</button>
      </div>
    </PhoneFrame>
  );
}

function VideoColumn({ ids, reverse = false, offset = "" }: { ids: string[]; reverse?: boolean; offset?: string }) {
  const list = [...ids, ...ids];
  return (
    <div className={`h-[620px] overflow-hidden ${offset}`}>
      <div className={`flex flex-col gap-4 animate-marquee-y ${reverse ? "[animation-direction:reverse]" : ""}`}>
        {list.map((id, i) => <TwinVideo key={i} scene={sceneById(id)} className="aspect-[9/14] w-full" />)}
      </div>
    </div>
  );
}

export function OneTake() {
  return (
    <section className="px-4 py-24">
      <Reveal className="mx-auto max-w-3xl text-center">
        <h2 className="text-5xl font-bold tracking-display md:text-6xl">One take of you.</h2>
        <p className="mt-4 text-lg text-muted-foreground">Read three live words, then talk for about a minute, on your phone or laptop. That's the only filming Twinly asks for. From that one take your AI twin films talking videos of you, in your language.</p>
      </Reveal>
      <div className="relative mx-auto mt-14 grid max-w-6xl grid-cols-2 items-center gap-4 md:grid-cols-[1fr_1fr_auto_1fr_1fr]">
        <VideoColumn ids={["studio", "villa", "street"]} offset="hidden md:block" />
        <VideoColumn ids={["showhome", "yacht", "gym"]} reverse offset="hidden md:block" />
        <div className="col-span-2 flex justify-center md:col-span-1"><RecordPhone /></div>
        <VideoColumn ids={["rooftop", "gym", "clinic"]} />
        <VideoColumn ids={["street", "living", "villa"]} reverse />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-linear-to-b from-background to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-background to-transparent" />
      </div>
    </section>
  );
}

export function LearnsAndRuns() {
  return (
    <section className="px-4 py-12">
      <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
        {[
          { t: "It learns you.", b: "A short brand profile, questions about how you sound, and samples of your writing. You read it and approve it before anything is written." },
          { t: "And runs without you.", b: "Your next four weeks are planned, each script is written and checked, and your twin films them. You approve every one. Posting at the planned hour is coming soon." },
        ].map((x, i) => (
          <Reveal key={x.t} delay={i * 120} className="rounded-3xl border bg-card p-8 shadow-card">
            <h3 className="text-3xl font-bold tracking-tight">{x.t}</h3>
            <p className="mt-3 text-muted-foreground">{x.b}</p>
          </Reveal>
        ))}
      </div>
      <Reveal className="mt-10 text-center text-2xl font-semibold text-muted-foreground">Stop asking <span className="text-foreground">"what do I post today?"</span></Reveal>
    </section>
  );
}

export function Problems() {
  const tick = useTicker(1100);
  const take = (tick % 4) + 1;
  const day = tick % 6;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Next week"];
  const cards = [
    { t: "Filming eats hours.", b: "Set up, film, film again, edit. One good video takes far longer than it looks.", v: (
      <div className="flex flex-wrap gap-2">{[1, 2, 3, 4].map((n) => <span key={n} className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${n === take ? "bg-destructive text-destructive-foreground scale-110" : "bg-muted text-muted-foreground"}`}>{n === take ? "● REC " : ""}Take {n}</span>)}</div>
    ) },
    { t: "The camera feels awful.", b: "So you keep pushing it to next week.", v: (
      <div className="flex flex-wrap gap-1.5">{days.map((d, i) => <span key={d} className={`rounded-lg px-2 py-1 text-[11px] font-medium ${i === day ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground line-through"}`}>{d}</span>)}<span className="w-full pt-1 text-xs text-muted-foreground">"Film a video" → moved again</span></div>
    ) },
    { t: "Silence costs you.", b: "Go quiet for two weeks and the feed moves on without you.", v: (
      <svg viewBox="0 0 200 60" className="h-16 w-full" fill="none" strokeWidth="2.5"><path className="animate-draw stroke-primary" d="M0 50 C40 45 70 30 100 25 S160 10 200 5" /><path className="animate-draw stroke-muted-foreground" d="M0 45 C40 40 60 38 90 40 S140 55 200 56" strokeDasharray="4 4" /><text x="150" y="20" className="fill-primary text-[9px] font-semibold">Competitor</text><text x="160" y="50" className="fill-muted-foreground text-[9px]">You</text></svg>
    ) },
    { t: "The blank page wins.", b: '"What do I even post today?"', v: (
      <ul className="space-y-1 text-xs">{["So today I want…", "Quick tip:…", "Here's a thought…", "Okay, real talk:…"].map((d) => <li key={d} className="flex justify-between rounded-lg bg-muted px-2 py-1"><span className="text-muted-foreground">{d}</span><span className="text-[10px] font-semibold text-muted-foreground">Draft</span></li>)}</ul>
    ) },
  ];
  return (
    <section className="px-4 py-24">
      <Reveal className="mx-auto max-w-3xl text-center">
        <h2 className="text-5xl font-bold tracking-display md:text-6xl">You know you should post. You don't.</h2>
        <p className="mt-4 text-lg text-muted-foreground">Consistency is the whole game. Doing it by hand is why you keep losing it.</p>
      </Reveal>
      <div className="mx-auto mt-12 grid max-w-6xl gap-4 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <Reveal key={c.t} delay={i * 100} className="flex flex-col rounded-3xl border bg-card p-6 shadow-card">
            <div className="grid min-h-28 items-center">{c.v}</div>
            <h3 className="mt-4 text-xl font-bold">{c.t}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{c.b}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

export function NeverDark() {
  const feed = [
    { who: "Your competitor", when: "Today", t: "How I open every first call", active: true },
    { who: "Your competitor", when: "Yesterday", t: "The mistake I see every single week", active: true },
    { who: "Your competitor", when: "Two days ago", t: "Five things I wish I had known sooner", active: true },
    { who: "You", when: "Two weeks ago", t: "Big news coming soon", active: false },
  ];
  return (
    <section className="px-4 py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
        <Reveal>
          <div className="space-y-3 rounded-3xl border bg-card p-5 shadow-card">
            {feed.map((f, i) => (
              <div key={i} className={`flex items-center gap-3 rounded-2xl border p-3 ${f.active ? "" : "opacity-50 grayscale"}`}>
                <img src={f.active ? sceneById("street").poster : sceneById("living").poster} alt="" loading="lazy" className="h-12 w-12 rounded-xl object-cover" />
                <div className="min-w-0"><div className="text-xs text-muted-foreground">{f.who} · {f.when}</div><div className="truncate font-semibold">{f.t}</div></div>
              </div>
            ))}
            <div className="pt-1 text-center text-sm font-semibold text-primary">Your next client is in this feed</div>
          </div>
        </Reveal>
        <div>
          <Reveal><h2 className="text-5xl font-bold tracking-display md:text-6xl">Never go dark again.</h2></Reveal>
          <div className="mt-8 space-y-6">
            {[
              ["Seen every week", "The people you want to work with see you in their feed week after week, on the networks they already scroll."],
              ["Worth the visit", "People check your profile before they buy, hire or refer. A profile that posted this week is worth the visit."],
              ["Better every week", "Coming soon: a weekly review reads what landed and what didn't, then tunes next week on its own: topics, formats, openings and posting hours."],
            ].map(([t, b], i) => (
              <Reveal key={t} delay={i * 120} className="border-l-2 border-primary pl-5">
                <h3 className="text-xl font-bold">{t}</h3>
                <p className="mt-1 text-muted-foreground">{b}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function EveryNetwork() {
  const tick = useTicker(2200);
  const active = tick % platforms.length;
  const scene = sceneById("villa");
  return (
    <section className="px-4 py-24">
      <Reveal className="mx-auto max-w-3xl text-center">
        <h2 className="text-5xl font-bold tracking-display md:text-6xl">One post becomes every network.</h2>
        <p className="mt-4 text-lg text-muted-foreground">Twinly shapes each video and caption for LinkedIn, Instagram, Facebook Pages, X, TikTok and YouTube Shorts. Auto-publishing is coming soon; until then you get the finished video and captions to post yourself.</p>
      </Reveal>
      <div className="mx-auto mt-12 flex max-w-5xl flex-wrap justify-center gap-4">
        {platforms.map((p, i) => (
          <Link key={p.slug} to="/platforms/$platform" params={{ platform: p.slug }}
            className={`w-40 rounded-3xl border bg-card p-3 shadow-card transition-all duration-500 ${i === active ? "-translate-y-3 scale-105 border-primary" : "opacity-80"}`}>
            <div className="flex items-center gap-1.5 text-xs font-semibold"><span className="grid h-5 w-5 place-items-center rounded-full bg-primary-soft text-[9px] text-primary">M</span>Maya · {p.name}</div>
            <p className="mt-2 line-clamp-2 text-xs">Stop selling hours. Sell the outcome.</p>
            <div className="relative mt-2 aspect-[4/5] overflow-hidden rounded-xl">
              <img src={scene.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute bottom-1 left-1 rounded-full bg-ink/70 px-1.5 text-[8px] text-primary-foreground">AI twin</span>
            </div>
          </Link>
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">Today you get the finished video and a caption for each network, ready to post.</p>
    </section>
  );
}

export function FieldTabs() {
  const [idx, setIdx] = useState(0);
  const f = fields[idx]!;
  const s = sceneById(f.scene);
  return (
    <section className="px-4 py-24">
      <Reveal className="mx-auto max-w-3xl text-center">
        <h2 className="text-5xl font-bold tracking-display md:text-6xl">Built for people whose face is their funnel.</h2>
        <p className="mt-4 text-lg text-muted-foreground">Pick your field and Twinly writes for it. Each field has a page of its own.</p>
      </Reveal>
      <div className="mx-auto mt-12 grid max-w-6xl gap-10 lg:grid-cols-[320px_1fr]">
        <div className="space-y-1">
          {fields.map((x, i) => (
            <button key={x.slug} type="button" onClick={() => setIdx(i)} className={`w-full rounded-2xl px-5 py-3 text-left transition-all ${i === idx ? "bg-card shadow-card" : "text-muted-foreground hover:text-foreground"}`}>
              <div className="font-semibold">{x.name}</div>
              {i === idx && <div className="mt-2 animate-fade-up"><p className="font-bold text-foreground">{x.headline}</p><p className="mt-1 text-sm text-muted-foreground">{x.body}</p><div className="mt-3 h-1 w-1/2 rounded-full bg-gradient-primary" /></div>}
            </button>
          ))}
        </div>
        <div key={f.slug} className="grid animate-fade-up items-center gap-8 md:grid-cols-2">
          <div className="space-y-4">
            {f.topics.map((t, i) => (
              <div key={t.title} className={`rounded-2xl p-4 ${i === 0 ? "bg-card shadow-card" : ""}`}>
                <div className="text-sm font-semibold text-primary">{t.kind}</div>
                <div className={`mt-1 ${i === 0 ? "font-bold" : "text-muted-foreground"}`}>{t.title}</div>
              </div>
            ))}
            <Link to={f.slug === "real-estate-agents" ? "/real-estate-agents" : ("/for/$field" as never)} params={{ field: f.slug } as never} className="inline-flex items-center gap-1 px-4 text-sm font-semibold text-primary">See the {f.name.toLowerCase()} page <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="relative mx-auto h-[440px] w-full max-w-sm">
            <div className="absolute left-0 top-10 h-[360px] w-44 -rotate-6 overflow-hidden rounded-[2rem] border-[5px] border-ink opacity-90"><img src={sceneById("studio").poster} alt="" loading="lazy" className="h-full w-full object-cover" /></div>
            <div className="absolute right-0 top-10 h-[360px] w-44 rotate-6 overflow-hidden rounded-[2rem] border-[5px] border-ink opacity-90"><img src={sceneById("living").poster} alt="" loading="lazy" className="h-full w-full object-cover" /></div>
            <PhoneFrame className="absolute left-1/2 top-0 z-10 h-[420px] w-52 -translate-x-1/2">
              <TwinVideo scene={s} className="h-full w-full rounded-none" showLabel={false} soundToggle />
            </PhoneFrame>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SettingsCarousel() {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (d: number) => ref.current?.scrollBy({ left: d * 240, behavior: "smooth" });
  return (
    <section className="px-4 py-24">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <h2 className="text-5xl font-bold tracking-display md:text-6xl">Same you. Many looks.</h2>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">These are sample looks of an AI twin, from a villa terrace to a rooftop and a yacht deck. Your own twin starts from your clip and your setting; we choose its look with you before the first video.</p>
        </Reveal>
        <div ref={ref} className="mt-10 flex snap-x gap-5 overflow-x-auto pb-4 [scrollbar-width:thin]">
          {scenes.map((s) => (
            <div key={s.id} className="w-52 shrink-0 snap-start">
              <TwinVideo scene={s} className="aspect-[9/16] w-full" showLabel={false} showBadge={false} />
              <div className="mt-2 text-sm text-muted-foreground">{s.long}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Maya's videos are made by her AI twin, from one short clip.</p>
          <div className="flex gap-2">
            <button type="button" aria-label="Previous" onClick={() => scroll(-1)} className="rounded-full border bg-card p-2 shadow-card"><ChevronLeft className="h-4 w-4" /></button>
            <button type="button" aria-label="Next" onClick={() => scroll(1)} className="rounded-full border bg-card p-2 shadow-card"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
