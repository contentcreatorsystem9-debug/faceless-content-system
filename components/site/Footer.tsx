"use client";
import { Link } from "./AppLink";
import { LogoMark } from "./Logo";
import { features, platforms, fields } from "@/lib/site/site-data";

export function Footer() {
  return (
    <footer className="border-t bg-card/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-5">
        <div className="md:col-span-2">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-foreground"><LogoMark /> Twinly</Link>
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">Film once. Show up every day. Your personal brand, run by your AI twin.</p>
        </div>
        <div>
          <div className="text-sm font-semibold">Product</div>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {features.map((f) => <li key={f.slug}><Link to={`/${f.slug}` as never} className="hover:text-foreground">{f.nav}</Link></li>)}
            <li><Link to="/pricing" className="hover:text-foreground">Pricing</Link></li>
          </ul>
        </div>
        <div>
          <div className="text-sm font-semibold">Platforms</div>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {platforms.map((p) => <li key={p.slug}><Link to="/platforms/$platform" params={{ platform: p.slug }} className="hover:text-foreground">{p.name}</Link></li>)}
          </ul>
        </div>
        <div>
          <div className="text-sm font-semibold">Use cases</div>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {fields.map((f) => <li key={f.slug}>{f.slug === "real-estate-agents" ? <Link to="/real-estate-agents" className="hover:text-foreground">Real estate</Link> : <Link to="/for/$field" params={{ field: f.slug }} className="hover:text-foreground">{f.name}</Link>}</li>)}
            <li><Link to="/compare" className="hover:text-foreground">Compare</Link></li>
          </ul>
        </div>
      </div>
      <div className="flex flex-col items-center gap-2 border-t px-6 py-6 text-center text-xs text-muted-foreground sm:flex-row sm:justify-between">
        <span>© 2026 Twinly. Videos on this site are made by an AI twin.</span>
        <span className="flex flex-wrap justify-center gap-4"><Link to="/safety" className="hover:text-foreground">Safety</Link><Link to="/about" className="hover:text-foreground">About</Link><Link to="/privacy" className="hover:text-foreground">Privacy</Link><Link to="/terms" className="hover:text-foreground">Terms</Link><Link to="/contact" className="hover:text-foreground">Contact</Link></span>
      </div>
    </footer>
  );
}

export function CTASection({ title = "Film once. Show up every day.", body = "Join the waitlist and hear first when we open.", note }: { title?: string; body?: string; note?: string }) {
  return (
    <section className="px-4 py-24">
      <div className="relative mx-auto max-w-5xl overflow-hidden rounded-[2.5rem] border bg-card px-6 py-16 text-center shadow-card">
        <div className="absolute inset-0 bg-glow opacity-80" />
        <div className="relative">
          <h2 className="mx-auto max-w-2xl text-4xl font-bold tracking-display md:text-6xl">{title}</h2>
          <p className="mx-auto mt-4 max-w-lg text-muted-foreground">{body}</p>
          <Link to="/early-access" className="mt-8 inline-flex items-center gap-2 rounded-full bg-gradient-primary px-7 py-3.5 font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
            Join the free waitlist →
          </Link>
          {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
        </div>
      </div>
    </section>
  );
}
