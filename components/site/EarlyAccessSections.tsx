"use client";
/* The landing copy intentionally contains natural apostrophes. */
/* eslint-disable react/no-unescaped-entities */
import { ArrowRight, CheckCircle2, Mic, ShieldCheck, ThumbsUp, Ticket, Trash2 } from "lucide-react";
import { useState } from "react";
import { submitForm } from "@/lib/site/forms";
import { sceneById } from "@/lib/site/media";
import { Link } from "./AppLink";
import { Reveal } from "./motion";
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
          <h1 className="animate-fade-up text-[2.6rem] font-extrabold leading-[0.98] tracking-display sm:text-5xl lg:text-6xl">Camera shy? No time to record? No studio?<br /><span className="text-gradient-primary">Get your videos every week anyway.</span></h1>
          <p className="mt-6 max-w-xl animate-fade-up text-lg text-muted-foreground [animation-delay:120ms]">Record one short clip, just once. Your AI twin makes videos of you every week, in your own voice. You approve every video before it goes out.</p>
          <span className="mt-6 inline-flex animate-fade-up items-center gap-2 rounded-full bg-primary-soft px-3.5 py-1.5 text-sm font-semibold text-primary [animation-delay:200ms]"><Ticket className="h-4 w-4" /> Join free. We email you when we open.</span>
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
