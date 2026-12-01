import type { WebpackOverrideFn } from "@remotion/bundler";

type WebpackConfig = Parameters<WebpackOverrideFn>[0];

/** Lets the Remotion bundle resolve "@/lib/..." imports, the same alias the Next.js app uses. */
export function addAppAlias(config: WebpackConfig, projectRoot: string): WebpackConfig {
  const alias = config.resolve?.alias;
  return {
    ...config,
    resolve: {
      ...config.resolve,
      alias: { ...(alias && !Array.isArray(alias) ? alias : {}), "@": projectRoot },
    },
  };
}
