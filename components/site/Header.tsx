"use client";
/* This effect synchronizes browser-only theme and scroll state after hydration. */
/* eslint-disable react-hooks/set-state-in-effect */
import { Link } from "./AppLink";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import { LogoMark } from "./Logo";
import { appLoginUrl } from "@/lib/site/site-config";

// The menu from "Landing Page Copy v2" (Dec 2026): a few plain links to the home page's sections
// instead of five dropdowns. The feature, platform and field pages stay linked from the footer.
// Plain <a> links: the browser jumps to the section, also when already on the home page.
const links = [
  { to: "/#how-it-works", label: "How it works" },
  { to: "/#who-is-it-for", label: "Who is it for" },
  { to: "/#pricing", label: "Pricing" },
  { to: "/#faq", label: "FAQ" },
];

export function Header() {
  const [dark, setDark] = useState(false);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("keydown", onKey); };
  }, []);
  const toggleDark = () => { const n = !dark; setDark(n); document.documentElement.classList.toggle("dark", n); };

  return (
    <header className="sticky top-0 z-50 px-3 pt-3">
      <div className={`mx-auto flex max-w-6xl items-center justify-between rounded-full px-4 py-2 transition-all duration-300 ${scrolled ? "border bg-card/80 shadow-card backdrop-blur-xl" : "border border-transparent"}`}>
        <Link to="/" className="flex items-center gap-2 text-xl font-bold tracking-tight text-foreground"><LogoMark /> Twinly</Link>
        <nav className="hidden items-center lg:flex">
          {links.map((l) => (
            <a key={l.to} href={l.to} className="rounded-full px-3 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground">{l.label}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button type="button" onClick={toggleDark} aria-label="Toggle dark mode" className="rounded-full p-2 text-muted-foreground hover:bg-accent hover:text-foreground">
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <a href={appLoginUrl} className="hidden rounded-full px-3 py-2 text-[15px] font-medium text-muted-foreground hover:text-foreground sm:inline-flex">Log in</a>
          <Link to="/early-access" className="hidden rounded-full bg-gradient-primary px-5 py-2.5 text-[15px] font-semibold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 sm:inline-flex">Join the free waitlist</Link>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open} className="rounded-full p-2 lg:hidden">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {open && (
        <div className="mx-auto mt-2 max-h-[75vh] max-w-6xl overflow-y-auto rounded-3xl border bg-popover p-3 shadow-card lg:hidden">
          {links.map((l) => (
            <a key={l.to} href={l.to} onClick={() => setOpen(false)} className="block rounded-2xl px-2.5 py-2.5 font-semibold hover:bg-accent/70">{l.label}</a>
          ))}
          <a href={appLoginUrl} className="block rounded-2xl px-2.5 py-2.5 font-semibold hover:bg-accent/70">Log in</a>
          <Link to="/early-access" onClick={() => setOpen(false)} className="mt-2 block rounded-full bg-gradient-primary px-5 py-2.5 text-center font-semibold text-primary-foreground shadow-glow">Join the free waitlist</Link>
        </div>
      )}
    </header>
  );
}
