"use client";
/* The landing copy intentionally contains natural apostrophes. */
/* eslint-disable react/no-unescaped-entities */
import { ArrowRight, Check, CheckCircle2, Mic, ShieldCheck, ThumbsUp, Ticket, Trash2, FileVideo, MessageSquare, CalendarDays, Clapperboard } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { submitForm } from "@/lib/site/forms";
import { sceneById, scenes } from "@/lib/site/media";
import { Link } from "./AppLink";
import { Reveal, useTicker } from "./motion";
import { PhoneFrame, TwinVideo } from "./TwinVideo";

export function WaitlistForm({ compact = false }: { compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // hidden spam trap: real people leave it empty
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  if (state === "done")
    return (
      <div className="mt-6 flex animate-fade-up items-center gap-3 rounded-2xl border bg-card p-5 text-left shadow-card">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-success" />
        <div><div className="font-semibold">You're on the list.</div><div className="text-sm text-muted-foreground">We'll email {email} the day we open. A confirmation is on its way.</div></div>
      </div>
    );
  return (
    <form
      className="mt-6 text-left"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        setError("");
        const result = await submitForm("waitlist", { email, website });
        if (result.ok) setState("done");
        else {
          setError(result.message);
          setState("idle");
        }
      }}
    >
      <label htmlFor={compact ? "email2" : "email"} className="text-sm font-medium">Your email</label>
      <div className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input id={compact ? "email2" : "email"} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className="h-13 flex-1 rounded-2xl border bg-card px-4 py-3 outline-hidden focus:ring-3 focus:ring-ring/30" />
        <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
        <button type="submit" disabled={state === "sending"} className="group inline-flex h-13 items-center justify-center gap-2 rounded-full bg-gradient-primary px-7 py-3 font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-70">
          {state === "sending" ? "Joining…" : <>Join the waitlist <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
        </button>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Free. We email you once when we open, and you can unsubscribe any time. We never sell your email. See our <Link to="/privacy" className="underline">Privacy policy</Link> and <Link to="/terms" className="underline">Terms</Link>.</p>
    </form>
  );
}

export function EAHero() {
  return (
    <section className="relative overflow-hidden px-4 pb-16 pt-10" id="join">
      <div className="pointer-events-none absolute inset-0 bg-glow" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <h1 className="animate-fade-up text-6xl font-extrabold leading-[0.98] tracking-display md:text-7xl lg:text-[5.5rem]">Show up every week.<br /><span className="text-gradient-primary">Film one clip.</span></h1>
          <p className="mt-6 max-w-xl animate-fade-up text-lg text-muted-foreground [animation-delay:120ms]">Twinly turns that clip into videos of you, writes scripts and captions in your voice, and checks every video before you see it.</p>
          <span className="mt-6 inline-flex animate-fade-up items-center gap-2 rounded-full bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary [animation-delay:200ms]"><Ticket className="h-4 w-4" /> Join free. Hear first when we open.</span>
          <WaitlistForm />
        </div>
        <div className="flex flex-col items-center">
          <PhoneFrame className="h-[600px] w-[300px] animate-float">
            <TwinVideo scene={sceneById("studio")} className="h-full w-full rounded-none" showLabel={false} soundToggle priority />
          </PhoneFrame>
          <p className="mt-4 text-sm text-muted-foreground">Maya's videos are made by her AI twin, from one short clip.</p>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  { t: "Record one clip", b: "On your phone or laptop, about a minute. It starts with three words we give you, to show it's really you, live. We show you what to say as you go.", scene: "living" },
  { t: "Set up your twin", b: "Our team checks your clip, then your twin is made, with your consent confirmed. You get a video style that fits your profession.", scene: "studio" },
  { t: "Tell it who you are", b: "A short brand form, and Twinly writes your brand profile. You read it and approve it before anything is written.", scene: "villa" },
  { t: "Approve your plan", b: "Pick how often you want to show up. Your next weeks are planned, and every topic and script waits for your OK.", scene: "rooftop" },
  { t: "While you sleep", b: "Twinly writes in your voice, films your twin videos and checks every one. Every video of you waits for your OK first, and you get an email when it is ready.", scene: "yacht" },
  { t: "Coming soon: every Sunday, it gets sharper", b: "Auto-publishing to your networks, and a weekly review that reads what landed and moves your topics, times and formats.", scene: "street" },
];

export function OneClipTimeline() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset["i"])); }),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <section className="px-4 py-20">
      <Reveal className="mx-auto max-w-6xl"><h2 className="text-5xl font-bold tracking-display md:text-6xl">One clip in. A week of posts out.</h2></Reveal>
      <div className="mx-auto mt-12 grid max-w-6xl gap-12 lg:grid-cols-2">
        <ol className="relative border-l-2 pl-10">
          {STEPS.map((s, i) => (
            <li key={s.t} data-i={i} ref={(el) => { refs.current[i] = el; }} className="relative min-h-[46vh] py-6">
              <span className={`absolute -left-[49px] top-9 grid h-4 w-4 place-items-center rounded-full transition-all duration-500 ${i <= active ? "scale-125 bg-primary shadow-glow" : "bg-border"}`} />
              <div className="text-sm font-semibold text-primary">Step {i + 1}</div>
              <h3 className={`mt-1 text-4xl font-bold tracking-tight transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}>{s.t}</h3>
              <p className={`mt-3 max-w-md text-lg text-muted-foreground transition-opacity duration-500 ${i === active ? "opacity-100" : "opacity-30"}`}>{s.b}</p>
            </li>
          ))}
        </ol>
        <div className="hidden lg:block">
          <div className="sticky top-28 flex flex-col items-center">
            <div className="relative">
              <PhoneFrame className="h-[560px] w-[280px]">
                <div key={active} className="h-full w-full animate-fade-up">
                  <TwinVideo scene={sceneById(STEPS[active]!.scene)} className="h-full w-full rounded-none" showLabel={false} />
                </div>
              </PhoneFrame>
              <div className="absolute -left-36 top-24 w-64 rounded-2xl border bg-card/95 p-3 shadow-card backdrop-blur animate-float">
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground"><span className="grid h-5 w-5 place-items-center rounded-full bg-tile-sky text-primary-foreground"><MessageSquare className="h-3 w-3" /></span>Email · now</div>
                <p className="mt-1.5 text-xs"><b>Twinly:</b> Your new video is ready. It passed all our quality checks. Watch it, then approve it or ask for a redo.</p>
              </div>
            </div>
            <p className="mt-4 max-w-xs text-center text-xs text-muted-foreground">A sample. Maya is an example twin; her videos are made by an AI twin.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function JoinBand({ title = "Join free. Hear first when we open." }: { title?: string }) {
  return (
    <section className="px-4 py-20">
      <Reveal className="relative mx-auto grid max-w-5xl items-center gap-10 overflow-hidden rounded-[2.5rem] border bg-card p-8 shadow-card md:grid-cols-[1.4fr_1fr] md:p-12">
        <div className="pointer-events-none absolute inset-0 bg-glow opacity-70" />
        <div className="relative"><h2 className="text-4xl font-bold tracking-display md:text-5xl">{title}</h2><WaitlistForm compact /></div>
        <div className="relative mx-auto w-full max-w-[260px] -rotate-3 rounded-3xl border-2 border-dashed border-primary/40 bg-primary-soft p-6 text-center animate-float">
          <div className="text-xs font-semibold uppercase tracking-widest text-primary">Waitlist</div>
          <div className="mt-2 text-6xl font-extrabold tracking-display text-gradient-primary">Free</div>
          <div className="mt-1 text-sm font-medium">to join. You hear first.</div>
          <div className="mt-4 border-t border-dashed border-primary/40 pt-3 text-sm font-bold">Twinly</div>
        </div>
      </Reveal>
    </section>
  );
}

const WEEK = [
  { d: "Mon", t: "Your calendar is your strategy", s: "studio" },
  { d: "Tue", t: "My four steps for your first 90 days in a new role", s: "" },
  { d: "Wed", t: "Ten years in: what I'd tell myself on day one", s: "" },
  { d: "Thu", t: "The one question I ask every new client", s: "rooftop" },
  { d: "Fri", t: "5 questions to ask before you hire a coach", s: "" },
];

export function WeekStrip() {
  const tick = useTicker(1200);
  const posted = tick % (WEEK.length + 3);
  return (
    <section className="px-4 py-20">
      <Reveal className="mx-auto max-w-6xl text-center"><h2 className="text-5xl font-bold tracking-display md:text-6xl">Show up every week, even the weeks you can't.</h2></Reveal>
      <div className="mx-auto mt-12 grid max-w-6xl grid-cols-2 gap-4 md:grid-cols-5">
        {WEEK.map((w, i) => (
          <div key={w.d} className={`overflow-hidden rounded-3xl border bg-card shadow-card transition-all duration-500 ${i < posted ? "opacity-100" : "translate-y-2 opacity-40"}`}>
            <div className="flex items-center justify-between px-4 pt-3 text-sm font-semibold"><span>{w.d}</span>{i < posted && <span className="flex animate-pop-in items-center gap-1 text-xs text-success"><Check className="h-3.5 w-3.5" />Ready</span>}</div>
            {w.s ? <TwinVideo scene={sceneById(w.s)} className="m-3 aspect-[4/5] rounded-2xl" showLabel={false} showCaption={false} /> : <div className="m-3 grid aspect-[4/5] place-items-center rounded-2xl bg-muted p-4 text-center text-sm font-semibold">{w.t}</div>}
            <p className="line-clamp-2 px-4 pb-4 text-xs text-muted-foreground">{w.t}</p>
          </div>
        ))}
      </div>
      <p className="mt-8 text-center text-lg font-semibold">{posted >= WEEK.length ? "5 posts ready this week. You didn't film a thing." : "This week so far: preparing…"}</p>
      <p className="mt-1 text-center text-xs text-muted-foreground">A sample week. The videos are an AI twin.</p>
    </section>
  );
}

export function GlueSection() {
  const [twinly, setTwinly] = useState(false);
  const tools = [
    { i: FileVideo, n: "Video app", b: "Paste your script here · 64% · Export .mp4" },
    { i: MessageSquare, n: "Post ideas, draft 3", b: "client story? maybe · the retinol thing" },
    { i: CalendarDays, n: "Scheduler", b: "M T W T F · 0 scheduled · Upload media" },
    { i: Clapperboard, n: "Videographer", b: "Can we move the shoot to Thursday? Full day. Bring 3 outfits." },
    { i: FileVideo, n: "Editor", b: "final_v4_FINAL.mp4 · Waiting for your notes" },
  ];
  return (
    <section className="px-4 py-20">
      <Reveal className="mx-auto max-w-3xl text-center"><h2 className="text-5xl font-bold tracking-display md:text-6xl">Stop being the glue between five tools.</h2></Reveal>
      <div className="mt-8 flex justify-center">
        <div className="inline-flex rounded-full border bg-card p-1 shadow-card">
          {["The usual way", "With Twinly"].map((l, i) => (
            <button key={l} type="button" onClick={() => setTwinly(i === 1)} className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${twinly === (i === 1) ? "bg-gradient-primary text-primary-foreground shadow-glow" : "text-muted-foreground"}`}>{l}</button>
          ))}
        </div>
      </div>
      <div key={String(twinly)} className="mx-auto mt-10 max-w-5xl animate-fade-up">
        {!twinly ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {tools.map((t, i) => { const I = t.i; return (
                <div key={t.n} className="rounded-2xl border bg-card p-4 shadow-card" style={{ transform: `rotate(${(i % 2 ? 1 : -1) * 2}deg)` }}>
                  <I className="h-5 w-5 text-muted-foreground" /><div className="mt-2 font-semibold">{t.n}</div><p className="mt-1 text-xs text-muted-foreground">{t.b}</p>
                </div>
              ); })}
            </div>
            <p className="mt-8 text-center text-lg font-semibold text-muted-foreground">You, carrying files between five tools. Every week.</p>
          </>
        ) : (
          <>
            <div className="grid items-center gap-5 md:grid-cols-[1fr_auto_2fr]">
              <TwinVideo scene={sceneById("living")} className="mx-auto aspect-[9/14] w-44" showCaption={false} />
              <ArrowRight className="mx-auto h-8 w-8 text-primary" />
              <div className="grid grid-cols-3 gap-3">{["studio", "rooftop", "villa"].map((s) => <TwinVideo key={s} scene={sceneById(s)} className="aspect-[9/14]" showLabel={false} />)}</div>
            </div>
            <p className="mt-8 text-center text-lg font-semibold">One clip in. Twinly does the rest.</p>
          </>
        )}
      </div>
    </section>
  );
}

export function FaceRules() {
  const items = [
    { i: Mic, t: "Made from a live recording", b: "Every twin starts with you reading three random words on camera and confirming it's you. Photos you add must match that face." },
    { i: ThumbsUp, t: "Your yes before your face goes out", b: "By default, every twin video comes to you before it posts. You decide how strict that is." },
    { i: Trash2, t: "Remove your recording any time", b: "Ask us and we delete your clip, your twin and your cloned voice." },
    { i: ShieldCheck, t: "What we make for you is yours", b: "Your clip, your profile and everything Twinly makes for you belong to you." },
  ];
  return (
    <section className="px-4 py-20">
      <Reveal className="mx-auto max-w-3xl text-center">
        <h2 className="text-5xl font-bold tracking-display md:text-6xl">Your face, your rules.</h2>
        <p className="mt-4 text-lg text-muted-foreground">A deepfake uses someone's face without their consent. Your twin is made from your own recording, with your OK, for your own posts.</p>
      </Reveal>
      <div className="mx-auto mt-12 grid max-w-6xl gap-4 md:grid-cols-2 lg:grid-cols-4">
        {items.map((x, k) => { const I = x.i; return (
          <Reveal key={x.t} delay={k * 90} className="rounded-3xl border bg-card p-6 shadow-card">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-primary"><I className="h-5 w-5" /></span>
            <h3 className="mt-4 text-lg font-bold">{x.t}</h3><p className="mt-2 text-sm text-muted-foreground">{x.b}</p>
          </Reveal>
        ); })}
      </div>
    </section>
  );
}

export function CostCompare() {
  return (
    <section className="px-4 py-20">
      <Reveal className="mx-auto max-w-3xl text-center"><h2 className="text-5xl font-bold tracking-display md:text-6xl">What being on camera every week usually takes.</h2></Reveal>
      <div className="mx-auto mt-12 grid max-w-5xl gap-5 md:grid-cols-2">
        <Reveal className="rounded-3xl border bg-card p-7 shadow-card">
          <div className="text-sm font-semibold text-muted-foreground">Hiring it out</div>
          <div className="mt-1 text-4xl font-extrabold tracking-display">Three people, three invoices</div>
          <ul className="mt-6 space-y-3 text-sm">
            {[["Videographer", "Filming, per shoot"], ["Editor", "Short videos, edited"], ["Social media manager", "Writing and posting"]].map(([a, b]) => (
              <li key={a} className="flex items-center justify-between rounded-2xl bg-muted p-3"><div><div className="text-xs text-muted-foreground">{a}</div><div className="font-medium">{b}</div></div><span className="text-xs font-semibold text-muted-foreground">Separate invoice</span></li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-1.5 text-[11px]">{["Brief call", "Shoot day, 9 to 5", "Edit notes, v3", "Approve posts"].map((x) => <span key={x} className="rounded-full bg-muted px-2.5 py-1">{x}</span>)}</div>
        </Reveal>
        <Reveal delay={120} className="relative overflow-hidden rounded-3xl border border-primary bg-card p-7 shadow-card">
          <div className="pointer-events-none absolute inset-0 bg-glow opacity-60" />
          <div className="relative">
            <div className="text-sm font-semibold text-primary">Twinly</div>
            <div className="mt-1 text-4xl font-extrabold tracking-display">One plan, one clip</div>
            <div className="mt-6 rounded-2xl bg-muted p-3">
              <div className="text-xs text-muted-foreground">Your plan</div>
              <div className="mt-2 flex gap-2">{scenes.slice(0, 4).map((s) => <img key={s.id} src={s.poster} alt="" loading="lazy" className="h-16 w-12 rounded-lg object-cover" />)}</div>
              <div className="mt-2 flex justify-between text-sm"><span>Twin videos every month</span><b className="text-success">included</b></div>
              <div className="flex justify-between text-sm"><span>Written, planned and quality-checked</span><b className="text-success">included</b></div>
            </div>
            <div className="mt-5 text-[11px]"><span className="rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary">Mon · Record 1 clip, about a minute</span></div>
          </div>
        </Reveal>
      </div>
      <p className="mx-auto mt-6 max-w-3xl text-center text-xs text-muted-foreground">Plan sizes and prices are announced before you pay anything. You record once; the clip covers every week after.</p>
    </section>
  );
}

export const EA_FAQ = [
  { q: "When does Twinly open?", a: "We are opening in stages. Everyone on the waitlist hears from us the day we open, and prices are announced before you pay anything." },
  { q: "Do you do it for me, or do I do it myself?", a: "Both. Our team prepares and checks every video, and you approve it. You stay in charge of what goes out." },
  { q: "Will it look and sound like me?", a: "Your twin is made from your own face and voice. Your scripts are written from your brand profile. You see every twin video before it goes out." },
  { q: "Can it post something without me?", a: "No. Every video waits for your yes. Auto-posting to your networks is coming soon; until then you get the finished video and captions to post yourself." },
  { q: "Where will it post?", a: "LinkedIn, Instagram, Facebook Pages, X, TikTok and YouTube Shorts. This is coming soon." },
  { q: "What happens if a video is not good enough?", a: "Every video goes through quality checks. We fix a failed one once automatically, and then our team looks at it. You only see videos that passed, and our mistakes never count against your plan." },
  { q: "How do I leave, and what happens to my recording?", a: "Ask us and we delete your clip, your twin and your cloned voice. See our privacy policy for details." },
  { q: "What do the plans cost?", a: "Prices are announced before you pay anything, with currency and tax shown clearly." },
];
