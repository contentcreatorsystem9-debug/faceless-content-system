"use client";
/* The landing copy intentionally contains natural apostrophes and quotation marks. */
/* eslint-disable react/no-unescaped-entities */
import { Link } from "./AppLink";
import { ArrowRight, BadgeCheck, Check, CheckCircle2, ChevronLeft, ChevronRight, Clapperboard, Pause, Play, ShieldCheck, Smartphone, ThumbsUp, Trash2, UserRound } from "lucide-react";
import { useEffect, useRef } from "react";
import { plans, useCases } from "@/lib/site/site-data";
import { editedSamples, scenes, sceneById } from "@/lib/site/media";
import { FAQ } from "./FeaturePage";
import { Reveal, useMotion, useTicker } from "./motion";
import { PeopleReel, PhoneFrame, TwinVideo } from "./TwinVideo";
import { WaitlistForm } from "./EarlyAccessSections";

// Home page, in the order of "Landing Page Copy v2" (Dec 2026, asked for by Zee): the visitor's
// problem first (camera shyness, no time, no studio), then how it works, what you get, who it is
// for, trust, plans, questions. Plain words; nothing that is not built yet is promised.

export function Hero() {
  return (
    <section id="join" className="relative scroll-mt-24 overflow-hidden px-4 pb-10 pt-14 text-center md:pt-20">
      <div className="pointer-events-none absolute inset-0 bg-glow" />
      <div className="relative mx-auto max-w-6xl">
        <h1 className="animate-fade-up text-[2.6rem] font-extrabold leading-[0.95] tracking-display text-foreground sm:text-5xl md:text-7xl lg:text-[5.5rem]">
          Camera shy? No time to record? No studio?<br />Get your videos every day anyway.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl animate-fade-up text-lg text-muted-foreground [animation-delay:120ms] md:text-xl">
          A done-for-you video service for doctors, real estate agents, coaches, lawyers and other experts. Record one short clip, just once. We make an AI twin that looks and sounds like you, and our team writes, makes and edits your videos every day. You only approve them.
        </p>
        <div className="mt-8 flex animate-fade-up flex-col items-center gap-3 [animation-delay:240ms]">
          <div className="w-full max-w-xl">
            <WaitlistForm />
          </div>
          <p className="text-sm font-medium text-foreground/80">Film once · Your AI twin does the rest · You approve every video</p>
        </div>
      </div>
    </section>
  );
}

const SCRIPT = "Hey, it's me, recording the clip that builds my digital twin. This is exactly how I look, sound and talk when I'm sharing something I genuinely care about.";

/** The person recording their clip: a muted loop that stops with "Pause motion". */
function RecordingVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const { paused } = useMotion();
  const s = sceneById("studio");
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (paused) v.pause();
    else void v.play().catch(() => {});
  }, [paused]);
  return <video ref={ref} src={s.video} poster={s.poster} muted loop playsInline autoPlay preload="metadata" aria-label="Recording a clip" className="h-full w-full object-cover" />;
}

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
          <RecordingVideo />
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

/** The wall's 15 clips (only ones with a real video), each in ONE column only: every clip shows once before any repeats. */
const WALL = [
  ["p-doctor", "r-finance", "villa", "p-chef"],
  ["studio", "r-lawyer", "p-realestate", "clinic"],
  ["p-fitness", "r-trainer", "rooftop", "p-coach"],
  ["r-realestate", "r-doctor", "yacht"],
] as const;

function VideoColumn({ ids, reverse = false, offset = "" }: { ids: readonly string[]; reverse?: boolean; offset?: string }) {
  // A short column (3 clips) runs its clips twice per loop so it always fills the 620 px box.
  const loop = ids.length < 4 ? [...ids, ...ids] : [...ids];
  const list = [...loop, ...loop];
  return (
    <div className={`h-[620px] overflow-hidden ${offset}`}>
      {/* Same speed whatever the length: 7.5 s per clip. */}
      <div style={{ animationDuration: `${loop.length * 7.5}s` }} className={`flex flex-col gap-4 animate-marquee-y ${reverse ? "[animation-direction:reverse]" : ""}`}>
        {list.map((id, i) => <TwinVideo key={i} scene={sceneById(id)} className="aspect-[9/14] w-full" showCaption={false} />)}
      </div>
    </div>
  );
}

/** The picture under the hero: you record once (middle), your AI twin's videos (around it). */
export function TwinPicture() {
  const { paused, toggle } = useMotion();
  return (
    <section className="px-4 pb-24">
      <div className="relative mx-auto grid max-w-6xl grid-cols-2 items-center gap-4 md:grid-cols-[1fr_1fr_auto_1fr_1fr]">
        <VideoColumn ids={WALL[0]} offset="hidden md:block" />
        <VideoColumn ids={WALL[1]} reverse offset="hidden md:block" />
        <div className="col-span-2 flex justify-center md:col-span-1"><RecordPhone /></div>
        <VideoColumn ids={WALL[2]} offset="hidden md:block" />
        <VideoColumn ids={WALL[3]} reverse offset="hidden md:block" />
        {/* Phones show two columns (8 and 7 clips): all 15 pass before a repeat. */}
        <VideoColumn ids={[...WALL[2], ...WALL[0]]} offset="md:hidden" />
        <VideoColumn ids={[...WALL[3], ...WALL[1]]} reverse offset="md:hidden" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-linear-to-b from-background to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-background to-transparent" />
        <button type="button" onClick={toggle} className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-card hover:text-foreground">
          {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />} {paused ? "Play motion" : "Pause motion"}
        </button>
      </div>
      <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted-foreground">In the middle, someone records their one short clip. Around it are sample videos made by AI twins. Each person gets their own twin, made only from their own clip.</p>
    </section>
  );
}

function SectionTitle({ title, intro }: { title: string; intro?: string }) {
  return (
    <Reveal className="mx-auto max-w-3xl text-center">
      <h2 className="text-5xl font-bold tracking-display md:text-6xl">{title}</h2>
      {intro && <p className="mt-4 text-lg text-muted-foreground">{intro}</p>}
    </Reveal>
  );
}

export function SoundFamiliar() {
  const tick = useTicker(1100);
  const take = (tick % 4) + 1;
  const day = tick % 6;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Next week"];
  const gear = tick % 4;
  const cards = [
    { t: "Camera shyness", b: "You're shy in front of the camera. You know what to say, but the camera makes you freeze. So you put it off again.", v: (
      <div className="flex flex-wrap gap-1.5">{days.map((d, i) => <span key={d} className={`rounded-lg px-2 py-1 text-[11px] font-medium ${i === day ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground line-through"}`}>{d}</span>)}<span className="w-full pt-1 text-xs text-muted-foreground">"Film a video" → moved again</span></div>
    ) },
    { t: "No time", b: "You don't have time to record. Setting up, filming, filming again, and editing takes hours. Your clients come first.", v: (
      <div className="flex flex-wrap gap-2">{[1, 2, 3, 4].map((n) => <span key={n} className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${n === take ? "bg-destructive text-destructive-foreground scale-110" : "bg-muted text-muted-foreground"}`}>{n === take ? "● REC " : ""}Take {n}</span>)}</div>
    ) },
    { t: "No studio", b: "You don't have an expensive studio setup. Good videos seem to need lights, a mic, a camera and an editor. That costs a lot.", v: (
      <ul className="space-y-1 text-xs">{["Lights", "Microphone", "Camera", "Video editor"].map((d, i) => <li key={d} className={`flex justify-between rounded-lg px-2 py-1 transition-all ${i === gear ? "bg-primary-soft text-foreground" : "bg-muted text-muted-foreground"}`}><span>{d}</span><span className="text-[10px] font-semibold">Costs money</span></li>)}</ul>
    ) },
    { t: "Don't know what to post", b: 'You don\'t know what to post. You open your phone and think, "What do I even say today?"', v: (
      <ul className="space-y-1 text-xs">{["So today I want…", "Quick tip:…", "Here's a thought…", "Okay, real talk:…"].map((d) => <li key={d} className="flex justify-between rounded-lg bg-muted px-2 py-1"><span className="text-muted-foreground">{d}</span><span className="text-[10px] font-semibold text-muted-foreground">Draft</span></li>)}</ul>
    ) },
    { t: "Inconsistent", b: "You start, then stop. You post for a week, then life gets busy and you go quiet.", v: (
      <svg viewBox="0 0 200 60" className="h-16 w-full" fill="none" strokeWidth="2.5"><path className="animate-draw stroke-primary" d="M0 50 C40 45 70 30 100 25 S160 10 200 5" /><path className="animate-draw stroke-muted-foreground" d="M0 45 C40 40 60 38 90 40 S140 55 200 56" strokeDasharray="4 4" /><text x="150" y="20" className="fill-primary text-[9px] font-semibold">Competitor</text><text x="160" y="50" className="fill-muted-foreground text-[9px]">You</text></svg>
    ) },
  ];
  return (
    <section className="px-4 py-24">
      <SectionTitle title="Sound familiar?" intro="Many experts know they should post videos. But something always stops them." />
      <div className="mx-auto mt-12 flex max-w-6xl flex-wrap justify-center gap-4">
        {cards.map((c, i) => (
          <Reveal key={c.t} delay={i * 100} className="flex w-full flex-col rounded-3xl border bg-card p-6 shadow-card sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.7rem)]">
            <div className="grid min-h-28 items-center">{c.v}</div>
            <h3 className="mt-4 text-xl font-bold">{c.t}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{c.b}</p>
          </Reveal>
        ))}
      </div>
      <Reveal className="mt-10 text-center text-2xl font-semibold text-muted-foreground">You only film once. <span className="text-foreground">Your AI twin handles the rest.</span></Reveal>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    { t: "Record a short sample, once", b: "Use your phone or laptop and talk for about a minute. That's all the filming we need.", icon: Smartphone },
    { t: "We make your AI twin", b: "From your clip, we create an AI twin that looks and sounds like you. It is made only with your permission.", icon: UserRound },
    { t: "Our team does all the work", b: "Done for you. We learn how you talk and what you know, plan your topics and write your scripts. Your AI twin records them, and we do all the editing: captions, clips, music and checks.", icon: Clapperboard },
    { t: "You approve and post", b: "You watch every video. Approve it, or ask for a change. Then post it on your social media.", icon: ThumbsUp },
  ];
  return (
    <section id="how-it-works" className="scroll-mt-24 px-4 py-24">
      <SectionTitle title="How it works" intro="You film once. Our team does the rest: your topics, scripts, videos and all the editing. You only approve." />
      <div className="mx-auto mt-12 grid max-w-6xl gap-4 md:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <Reveal key={s.t} delay={i * 100} className="flex flex-col rounded-3xl border bg-card p-6 shadow-card">
            <div className="flex items-center justify-between">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-primary text-lg font-bold text-primary-foreground shadow-glow">{i + 1}</span>
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-soft text-primary"><s.icon className="h-7 w-7" /></span>
            </div>
            <h3 className="mt-4 text-xl font-bold">{s.t}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{s.b}</p>
          </Reveal>
        ))}
      </div>
      <Reveal className="mt-10 text-center">
        <a href="#join" className="group inline-flex items-center gap-2 rounded-full bg-gradient-primary px-7 py-3.5 font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
          Join the free waitlist <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </a>
      </Reveal>
    </section>
  );
}

/** Finished videos made by our editing engine, each on a different template (owner, 11 Dec 2026). */
export function FinishedVideos() {
  return (
    <section id="samples" className="scroll-mt-24 px-4 py-24">
      <SectionTitle title="Finished videos, ready to post" intro="Our editing engine adds the captions, the clips, the music and a closing card with your name. Every video can have its own look." />
      <div className="mx-auto mt-12 flex max-w-7xl snap-x snap-mandatory gap-5 overflow-x-auto px-2 pb-4 xl:justify-center xl:overflow-visible">
        {editedSamples.map((s, i) => (
          <Reveal key={s.id} delay={i * 90} className="flex shrink-0 snap-center flex-col items-center">
            <TwinVideo scene={s} className="aspect-[9/16] w-[220px] ring-1 xl:w-[180px] ring-border" showLabel={false} showBadge={false} showCaption={false} shade={false} soundToggle />
            <p className="mt-3 text-sm font-semibold">{s.label}</p>
            <p className="text-xs text-muted-foreground">{s.look} look · {s.language}</p>
          </Reveal>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">Samples: AI-made people and one of our own team, not real clients. Turn the sound on to hear them.</p>
    </section>
  );
}

export function WhatYouGet() {
  const items = [
    ["Your own AI twin.", "It looks and sounds like you, made from your one short clip."],
    ["Scripts in your voice.", "Written from your knowledge, your topics and the way you talk."],
    ["A content plan.", "Your next weeks of video topics are planned for you."],
    ["Fully edited videos.", "We do all the editing: captions, extra visuals and music, ready to post."],
    ["A caption for each platform.", "For LinkedIn, Instagram, Facebook, X, TikTok and YouTube Shorts."],
    ["Quality checks.", "Every video is checked by our system and by a person before you see it."],
    ["Full control.", "Nothing is posted without your approval."],
  ];
  return (
    <section className="px-4 py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1fr_auto]">
        <div>
          <Reveal><h2 className="text-5xl font-bold tracking-display md:text-6xl">What you get</h2></Reveal>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {items.map(([t, b], i) => (
              <Reveal key={t} delay={i * 80} className="border-l-2 border-primary pl-5">
                <h3 className="text-xl font-bold">{t}</h3>
                <p className="mt-1 text-muted-foreground">{b}</p>
              </Reveal>
            ))}
          </div>
        </div>
        <Reveal className="flex justify-center">
          <PeopleReel phoneClassName="h-[520px] w-64" ids={["p-realestate", "p-fitness", "p-chef", "p-doctor"]} />
        </Reveal>
      </div>
    </section>
  );
}

export function WhoIsItFor() {
  return (
    <section id="who-is-it-for" className="scroll-mt-24 px-4 py-24">
      <SectionTitle title="Who is it for?" intro="If people choose you because they trust you, video helps. Here are some examples." />
      <div className="mx-auto mt-12 flex max-w-6xl flex-wrap justify-center gap-4">
        {useCases.map((u, i) => (
          <Reveal key={u.name} delay={(i % 3) * 80} className="flex w-full flex-col rounded-3xl border bg-card p-6 shadow-card sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.7rem)]">
            <h3 className="text-lg font-bold">{u.name}</h3>
            <p className="mt-2 flex-1 text-sm text-muted-foreground">{u.plain ? u.idea : `"${u.idea}"`}</p>
            {u.to && (
              <Link to={u.to as never} params={u.params as never} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                See the page <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </Reveal>
        ))}
      </div>
      <Reveal className="mt-10 text-center text-lg text-muted-foreground">Don't see your field? <span className="font-semibold text-foreground">If your customers trust you, your AI twin can help them find you.</span></Reveal>
    </section>
  );
}

export function TrustAndSafety() {
  const items = [
    { icon: ShieldCheck, t: "Your likeness stays yours.", b: "Your AI twin is made from your own recording, only with your permission." },
    { icon: CheckCircle2, t: "You approve every video.", b: "No video goes out without your yes." },
    { icon: Trash2, t: "Delete any time.", b: "Ask us, and we delete your clip, your AI twin and your cloned voice." },
    { icon: BadgeCheck, t: "What we make is yours.", b: "Your clip, your profile and your videos belong to you." },
  ];
  return (
    <section className="px-4 py-24">
      <SectionTitle title="Your face. Your voice. Your rules." />
      <div className="mx-auto mt-12 grid max-w-6xl gap-4 md:grid-cols-2 lg:grid-cols-4">
        {items.map((x, i) => (
          <Reveal key={x.t} delay={i * 100} className="flex flex-col rounded-3xl border bg-card p-6 shadow-card">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-primary"><x.icon className="h-5 w-5" /></span>
            <h3 className="mt-4 text-xl font-bold">{x.t}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{x.b}</p>
          </Reveal>
        ))}
      </div>
      <div className="mt-8 text-center">
        <Link to="/safety" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">How we keep your twin safe <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </section>
  );
}

export function Plans() {
  return (
    <section id="pricing" className="scroll-mt-24 px-4 py-24">
      <SectionTitle title="Simple plans" />
      <div className="mx-auto mt-12 grid max-w-6xl gap-5 md:grid-cols-3">
        {plans.map((p, i) => (
          <Reveal key={p.name} delay={i * 100} className={`relative rounded-3xl border bg-card p-8 shadow-card ${p.featured ? "border-primary md:-translate-y-4" : ""}`}>
            {p.featured && <span className="absolute -top-3 left-8 rounded-full bg-gradient-primary px-3 py-1 text-xs font-semibold text-primary-foreground">Most popular</span>}
            <h3 className="text-2xl font-bold">{p.name}</h3>
            <p className="text-sm text-muted-foreground">{p.desc}</p>
            <div className="mt-6"><span className="text-2xl font-extrabold tracking-display">Price announced at launch</span></div>
            <ul className="mt-6 space-y-3">{p.items.map((x) => <li key={x} className="flex items-center gap-2 text-sm"><Check className="h-4 w-4 shrink-0 text-primary" />{x}</li>)}</ul>
            <Link to="/early-access#join" className={`mt-8 block rounded-full py-3 text-center font-semibold transition-transform hover:-translate-y-0.5 ${p.featured ? "bg-gradient-primary text-primary-foreground shadow-glow" : "border bg-background"}`}>Join the free waitlist</Link>
          </Reveal>
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">Prices are announced before you pay anything.</p>
    </section>
  );
}

export const HOME_FAQ = [
  { q: "Do I need to be good on camera?", a: "No. You record one short clip, once. After that, your AI twin makes the videos." },
  { q: "Do I need a studio or special equipment?", a: "No. Your phone or laptop is enough. We take care of the editing." },
  { q: "Will it really look and sound like me?", a: "Yes. Your AI twin is made from your own face and voice. Your scripts are written in your style." },
  { q: "Can a video be posted without my approval?", a: "No. You see every video first. You approve it or ask for a change." },
  { q: "Do you do it for me, or do I do it myself?", a: "Both. Our team prepares and checks every video, and you approve it. You stay in charge of what goes out." },
  { q: "Where can I post the videos?", a: "On LinkedIn, Instagram, Facebook, X, TikTok and YouTube Shorts. Today you get the finished video and a caption for each one, ready to post." },
  { q: "What happens to my recording if I leave?", a: "Ask us, and we delete your clip, your AI twin and your cloned voice." },
];

export function HomeFAQ() {
  return (
    <div id="faq" className="scroll-mt-24">
      <FAQ title="Questions? Answers." items={HOME_FAQ} />
    </div>
  );
}

// Used by the AI clone feature page.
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
