"use client";
import { Link } from "@/components/site/AppLink";
import { Check } from "lucide-react";
import { FAQ } from "@/components/site/FeaturePage";
import { Reveal } from "@/components/site/motion";

// The plans are Creator, Pro and Agency (the limits match the app: lib/plans.ts in the main project).
// Prices are not decided yet, so none is shown. Do not add numbers until they are.
const plans = [
  { name: "Creator", desc: "For one expert getting started.", items: ["8 twin videos a month", "Up to 45 seconds each", "1 twin", "1 free redo per video", "Scripts and captions in your voice", "Quality checks on every video"] },
  { name: "Pro", desc: "For showing up every week.", items: ["16 twin videos a month", "Up to 60 seconds each", "1 twin", "1 free redo per video", "Content calendar for your next weeks", "Quality checks on every video"], featured: true },
  { name: "Agency", desc: "For teams and agencies.", items: ["40 twin videos a month", "Up to 60 seconds each", "Up to 5 clients, each with their own twin", "1 free redo per video", "Everything in Pro", "Quality checks on every video"] },
];

export default function Pricing() {
  return (
    <>
      <section className="relative px-4 pb-10 pt-16 text-center">
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <h1 className="relative animate-fade-up text-6xl font-extrabold tracking-display md:text-7xl">Simple plans.</h1>
        <p className="relative mx-auto mt-4 max-w-xl animate-fade-up text-lg text-muted-foreground">Prices are announced before you pay anything. Join the waitlist and you hear first.</p>
      </section>
      <section className="px-4 pb-16">
        <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.name} delay={i * 100} className={`relative rounded-3xl border bg-card p-8 shadow-card ${p.featured ? "border-primary md:-translate-y-4" : ""}`}>
              {p.featured && <span className="absolute -top-3 left-8 rounded-full bg-gradient-primary px-3 py-1 text-xs font-semibold text-primary-foreground">Most popular</span>}
              <h2 className="text-2xl font-bold">{p.name}</h2>
              <p className="text-sm text-muted-foreground">{p.desc}</p>
              <div className="mt-6"><span className="text-3xl font-extrabold tracking-display">Price soon</span></div>
              <ul className="mt-6 space-y-3">{p.items.map((x) => <li key={x} className="flex items-center gap-2 text-sm"><Check className="h-4 w-4 shrink-0 text-primary" />{x}</li>)}</ul>
              <Link to="/early-access#join" className={`mt-8 block rounded-full py-3 text-center font-semibold transition-transform hover:-translate-y-0.5 ${p.featured ? "bg-gradient-primary text-primary-foreground shadow-glow" : "border bg-background"}`}>Join the waitlist</Link>
            </Reveal>
          ))}
        </div>
        <p className="mx-auto mt-8 max-w-2xl text-center text-xs text-muted-foreground">Plan sizes may change before we open. A video counts only when it is delivered to you; our own mistakes never count against your plan.</p>
      </section>
      <FAQ items={[
        { q: "When do you open?", a: "We are opening in stages. Everyone on the waitlist hears from us the day we open." },
        { q: "What happens to a video that fails a quality check?", a: "We fix it once automatically, then our team looks at it. You only see videos that passed, and it does not count against your plan." },
        { q: "Can I cancel?", a: "You will be able to cancel at any time. We publish the full terms together with the prices." },
      ]} />
    </>
  );
}
