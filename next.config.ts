import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Site videos and pictures: browsers keep them for a day (and may use them up to a week while
  // they check for a newer copy), so a second visit or a looping video wall does not download
  // them again. A replaced file reaches everyone within a day.
  async headers() {
    const keep = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/videos/:path*", headers: keep },
      { source: "/images/:path*", headers: keep },
      { source: "/templates/:path*", headers: keep },
    ];
  },
  partialPrefetching: true,
  // Claude prompts are read from /prompts at run time (lib/prompts.ts), so ship them with every route.
  outputFileTracingIncludes: {
    "/*": ["./prompts/**/*.md"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
