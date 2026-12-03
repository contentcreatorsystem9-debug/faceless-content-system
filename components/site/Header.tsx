"use client";
/* This effect synchronizes browser-only theme and scroll state after hydration. */
/* eslint-disable react-hooks/set-state-in-effect */
import { Link } from "./AppLink";
import {
  BarChart3, BookOpen, BriefcaseBusiness, CalendarCheck, Camera, ChevronDown, Compass, Info, Mail, Menu, Moon, PenLine,
  Rocket, Scale, Send, Stethoscope, Sun, Users, Video, X, ArrowLeftRight, Music2,
  Building2, CircleHelp, ShieldCheck,
} from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { LogoMark } from "./Logo";
import { sceneById } from "@/lib/site/media";
import { appLoginUrl } from "@/lib/site/site-config";

type Item = { to: string; params?: Record<string, string>; label: string; desc: string; icon: ComponentType<{ className?: string }>; tile: string; soon?: boolean };

const make: Item[] = [
  { to: "/ai-post-generator", label: "Scripts & captions", desc: "In your voice, from your brand profile, with a caption for every network", icon: PenLine, tile: "bg-tile-violet" },
  { to: "/ai-clone", label: "AI twin reels", desc: "Talking reels of you from one short clip", icon: Video, tile: "bg-tile-red" },
  { to: "/quality-checks", label: "Quality checks", desc: "Six checks, and a person, before anything reaches you", icon: ShieldCheck, tile: "bg-tile-green" },
];
const run: Item[] = [
  { to: "/content-autopilot", label: "Content calendar", desc: "Your next weeks planned, with your OK on every topic", icon: CalendarCheck, tile: "bg-tile-orange" },
  { to: "/social-media-publishing", label: "Publishing & approvals", desc: "Auto-posting to six networks, after you approve", icon: Send, tile: "bg-tile-blue", soon: true },
  { to: "/social-media-analytics", label: "Analytics & weekly review", desc: "It learns from your numbers every week", icon: BarChart3, tile: "bg-tile-pink", soon: true },
];
const plat = (slug: string) => ({ to: "/platforms/$platform", params: { platform: slug } });
const platformItems: Item[] = [
  { ...plat("linkedin"), label: "LinkedIn", desc: "Video and a professional caption, ready to post. Auto-post soon", icon: BriefcaseBusiness, tile: "bg-tile-blue" },
  { ...plat("instagram"), label: "Instagram", desc: "Reels with captions and hashtags, ready to post. Auto-post soon", icon: Camera, tile: "bg-tile-pink" },
  { ...plat("facebook"), label: "Facebook", desc: "Videos and captions for your Page. Auto-post soon", icon: Users, tile: "bg-tile-sky" },
  { ...plat("x"), label: "X", desc: "Short video and a post under 280 characters. Auto-post soon", icon: Send, tile: "bg-ink" },
  { ...plat("tiktok"), label: "TikTok", desc: "Vertical videos of your twin. Auto-post soon", icon: Music2, tile: "bg-ink" },
  { ...plat("youtube-shorts"), label: "YouTube Shorts", desc: "Shorts of you, with titles and descriptions. Auto-post soon", icon: Video, tile: "bg-tile-red" },
];
const field = (slug: string) => ({ to: "/for/$field", params: { field: slug } });
const useCaseItems: Item[] = [
  { ...field("doctors"), label: "Doctors and clinics", desc: "Reels built on the questions patients ask every day", icon: Stethoscope, tile: "bg-tile-sky" },
  { ...field("lawyers"), label: "Lawyers", desc: "The law in plain words, and the trust that follows", icon: Scale, tile: "bg-tile-violet" },
  { ...field("founders"), label: "Founders and tech", desc: "Show customers and future hires that you show up", icon: Rocket, tile: "bg-tile-pink" },
  { ...field("coaches"), label: "Coaches and consultants", desc: "Your best thinking, every week", icon: Compass, tile: "bg-tile-orange" },
  { ...field("agencies"), label: "Agencies", desc: "Many clients, one place, a quality check on every video", icon: Building2, tile: "bg-tile-slate" },
];
const resourceItems: Item[] = [
  { to: "/safety", label: "Safety & consent", desc: "Your face, your rules: how your twin is made and kept", icon: ShieldCheck, tile: "bg-tile-green" },
  { to: "/early-access#faq", label: "FAQ", desc: "Short answers about the twin, posting and prices", icon: CircleHelp, tile: "bg-tile-sky" },
  { to: "/compare", label: "Compare", desc: "Twinly side by side with other ways of doing it", icon: ArrowLeftRight, tile: "bg-tile-violet" },
  { to: "/blog", label: "Blog", desc: "Guides on posting consistently", icon: BookOpen, tile: "bg-tile-orange", soon: true },
  { to: "/about", label: "About", desc: "Who builds Twinly and why", icon: Info, tile: "bg-tile-slate" },
  { to: "/contact", label: "Contact", desc: "Questions, partnerships and help", icon: Mail, tile: "bg-tile-blue" },
];

function MenuItem({ item, onClick }: { item: Item; onClick?: () => void }) {
  const Icon = item.icon;
  return (
    <Link to={item.to as never} params={item.params as never} onClick={onClick} className="group/item flex items-start gap-3 rounded-2xl p-2.5 transition-colors hover:bg-accent/70">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-primary-foreground shadow-sm transition-transform group-hover/item:scale-110 ${item.tile}`}><Icon className="h-4.5 w-4.5" /></span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-[15px] font-semibold text-foreground">{item.label}{item.soon && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">Soon</span>}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{item.desc}</span>
      </span>
    </Link>
  );
}

function Label({ children }: { children: string }) {
  return <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{children}</div>;
}

function PromoCard({ scene, title, body, to }: { scene: string; title: string; body: string; to: string }) {
  const s = sceneById(scene);
  return (
    <Link to={to as never} className="group/promo block overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="relative h-40 overflow-hidden">
        {s.video ? (
          <video src={s.video} poster={s.poster} muted loop autoPlay playsInline preload="none" className="h-full w-full object-cover transition-transform duration-700 group-hover/promo:scale-105" />
        ) : (
          <img src={s.poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover/promo:scale-105" />
        )}
        <span className="absolute bottom-2 left-2 rounded-full bg-ink/70 px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">AI twin video</span>
      </div>
      <div className="p-3.5">
        <div className="font-semibold text-foreground">{title}</div>
        <div className="mt-1 text-[13px] leading-snug text-muted-foreground">{body}</div>
      </div>
    </Link>
  );
}

function Panel({ label, open, onOpen, onClose, width, align = "center", children }: { label: string; open: boolean; onOpen: () => void; onClose: () => void; width: string; align?: "center" | "right"; children: React.ReactNode }) {
  return (
    <div className={align === "right" ? "relative" : ""} onMouseEnter={onOpen} onMouseLeave={onClose}>
      <button type="button" onClick={() => (open ? onClose() : onOpen())} aria-expanded={open}
        className={`inline-flex items-center gap-1 rounded-full px-3 py-2 text-[15px] font-medium transition-colors ${open ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
        {label} <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`absolute top-full pt-3 transition-all duration-300 ${align === "right" ? "right-0" : "left-1/2 -translate-x-1/2"} ${open ? "visible translate-y-0 opacity-100" : "invisible -translate-y-2 opacity-0"}`} style={{ width }}>
        <div className="rounded-[1.75rem] border bg-popover p-3 shadow-card">{children}</div>
      </div>
    </div>
  );
}

export function Header() {
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("keydown", onKey); };
  }, []);
  const toggleDark = () => { const n = !dark; setDark(n); document.documentElement.classList.toggle("dark", n); };
  const p = (id: string) => ({ open: menu === id, onOpen: () => setMenu(id), onClose: () => setMenu((m) => (m === id ? null : m)) });
  const close = () => setMenu(null);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3">
      <div className={`mx-auto flex max-w-6xl items-center justify-between rounded-full px-4 py-2 transition-all duration-300 ${scrolled ? "border bg-card/80 shadow-card backdrop-blur-xl" : "border border-transparent"}`}>
        <Link to="/" className="flex items-center gap-2 text-xl font-bold tracking-tight text-foreground"><LogoMark /> Twinly</Link>
        <nav className="relative hidden items-center lg:flex" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) close(); }}>
          <Panel label="Product" width="800px" {...p("product")}>
            <div className="grid grid-cols-[1fr_1fr_240px] gap-3">
              <div className="pt-2"><Label>Make</Label>{make.map((i) => <MenuItem key={i.label} item={i} />)}</div>
              <div className="pt-2"><Label>Run</Label>{run.map((i) => <MenuItem key={i.label} item={i} />)}</div>
              <PromoCard scene="studio" title="Film once. Show up every week." body="One short clip becomes your AI twin." to="/ai-clone" />
            </div>
          </Panel>
          <Panel label="Platforms" width="410px" {...p("platforms")}>
            <div className="pt-2"><Label>Where Twinly posts</Label>{platformItems.map((i) => <MenuItem key={i.label} item={i} />)}</div>
            <div className="mx-2.5 mt-2 border-t pt-3 pb-1 text-[13px] text-muted-foreground">Finished videos and captions today. One calendar publishes to all six soon.</div>
          </Panel>
          <Panel label="Use cases" width="660px" {...p("usecases")}>
            <div className="grid grid-cols-[240px_1fr] gap-3">
              <PromoCard scene="showhome" title="Every listing on video" body="Listing photos become property videos your twin presents." to="/real-estate-agents" />
              <div className="pt-2"><Label>By profession</Label>{useCaseItems.map((i) => <MenuItem key={i.label} item={i} />)}</div>
            </div>
          </Panel>
          <Link to="/pricing" className="rounded-full px-3 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground">Pricing</Link>
          <Panel label="Resources" width="340px" align="right" {...p("resources")}>
            {resourceItems.map((i) => <MenuItem key={i.label} item={i} />)}
          </Panel>
        </nav>
        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleDark} aria-label="Toggle dark mode" className="rounded-full p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <a href={appLoginUrl} className="hidden rounded-full px-3 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground sm:inline-flex">Log in</a>
          <Link to="/early-access" className="hidden rounded-full bg-gradient-primary px-5 py-2.5 text-[15px] font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 sm:inline-flex">Get early access</Link>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Menu" className="rounded-full p-2 lg:hidden">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {open && (
        <div className="mx-auto mt-2 max-h-[75vh] max-w-6xl overflow-y-auto rounded-3xl border bg-popover p-3 shadow-card lg:hidden">
          {([["Product", [...make, ...run]], ["Platforms", platformItems], ["Use cases", useCaseItems], ["Resources", resourceItems]] as const).map(([title, items]) => (
            <div key={title} className="mb-2"><Label>{title}</Label>{items.map((i) => <MenuItem key={i.label} item={i} onClick={() => setOpen(false)} />)}</div>
          ))}
          <Link to="/pricing" onClick={() => setOpen(false)} className="block px-2.5 py-2 font-semibold">Pricing</Link>
          <a href={appLoginUrl} className="block px-2.5 py-2 font-semibold">Log in</a>
        </div>
      )}
    </header>
  );
}
