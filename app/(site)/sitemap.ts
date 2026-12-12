import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site/page-meta";
import { features, fields, platforms } from "@/lib/site/site-data";

export default function sitemap(): MetadataRoute.Sitemap {
  // No /blog: it has no articles yet (cards only), so it stays out of Google until it does.
  const fixed = ["/", "/pricing", "/early-access", "/compare", "/safety", "/about", "/contact", "/privacy", "/terms"];
  const paths = [
    ...fixed,
    ...features.map((f) => `/${f.slug}`),
    ...platforms.map((p) => `/platforms/${p.slug}`),
    ...fields.map((f) => (f.slug === "real-estate-agents" ? "/real-estate-agents" : `/for/${f.slug}`)),
  ];
  return paths.map((path) => ({ url: `${siteUrl}${path}`, changeFrequency: path === "/" ? "weekly" : "monthly", priority: path === "/" ? 1 : 0.6 }));
}
