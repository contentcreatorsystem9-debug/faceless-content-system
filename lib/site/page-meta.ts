import type { Metadata } from "next";
import { features, fields, platforms } from "@/lib/site/site-data";

// One place for every page's title, description and link preview (the Lovable export had these
// per page; the first Next.js port lost them). The root layout adds " — Twinly" to each title.

export const siteName = "Twinly";
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

type Meta = { title: string; description: string };

const featureMeta = Object.fromEntries(features.map((f) => [`/${f.slug}`, { title: f.nav, description: f.intro }]));

const fixed: Record<string, Meta> = {
  "/about": { title: "About", description: "Who builds Twinly and why." },
  "/blog": { title: "Blog", description: "Guides on posting consistently and building a personal brand. First guides coming soon." },
  "/compare": { title: "Compare", description: "Twinly compared with filming by hand, schedulers and agencies." },
  "/contact": { title: "Contact", description: "Questions, partnerships or help with your twin. Send us a message." },
  "/early-access": { title: "Early access", description: "Join the Twinly waitlist and hear first when we open." },
  "/pricing": { title: "Pricing", description: "Creator, Pro and Agency plans for your AI twin. Prices are announced before you pay anything." },
  "/safety": { title: "Safety & consent", description: "Your face, your rules: your twin is made from your own recording, with your consent, and nothing goes out without your yes." },
  "/privacy": { title: "Privacy policy", description: "What Twinly collects, why, who helps us handle it, and your choices." },
  "/terms": { title: "Terms of use", description: "The terms for using Twinly early access." },
};

export function metaFor(path: string): Meta {
  const found = fixed[path] ?? featureMeta[path];
  if (!found) throw new Error(`No page metadata for ${path}`);
  return found;
}

/** Metadata for a page: title, description, canonical link and the link preview (Open Graph, X). */
export function buildMetadata(path: string, meta: Meta = metaFor(path)): Metadata {
  const full = `${meta.title} — ${siteName}`;
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: path },
    openGraph: { title: full, description: meta.description, url: path, type: "website", siteName },
    twitter: { card: "summary_large_image", title: full, description: meta.description },
  };
}

export const pageMetadata = (path: string): Metadata => buildMetadata(path);

export function platformMetadata(slug: string): Metadata {
  const p = platforms.find((x) => x.slug === slug);
  if (!p) return {};
  return buildMetadata(`/platforms/${slug}`, { title: `For ${p.name}`, description: p.tagline });
}

export function fieldMetadata(slug: string): Metadata {
  const f = fields.find((x) => x.slug === slug);
  if (!f) return {};
  const path = slug === "real-estate-agents" ? "/real-estate-agents" : `/for/${slug}`;
  return buildMetadata(path, { title: `For ${f.name.toLowerCase()}`, description: f.headline });
}
