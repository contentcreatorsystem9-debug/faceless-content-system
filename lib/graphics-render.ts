import "server-only";
import os from "node:os";
import path from "node:path";
import { readEnv } from "@/lib/config";
import { graphicsLayerPropsSchema, layerFrames, type GraphicsLayerProps } from "@/lib/graphics-layer";
import { addAppAlias } from "@/remotion/webpack-alias";

// Renders the Remotion graphics layer (docs/REMOTION-PLAN.md step 4) to a
// TRANSPARENT video file: VP9 with an alpha channel in a .webm. Not wired into
// the edit pipeline yet: it is tried on the laptop first (npm run remotion:sample).
//
// Licence: Remotion asks every server render for a licence key. Set
// REMOTION_LICENSE_KEY to "free-license" only if the company qualifies (total
// headcount 3 or fewer, remotion.dev/docs/license), else to the paid key
// (rm_sec_...). Unset = no key (Remotion prints a reminder).
//
// Browser: Remotion downloads its own headless Chrome on first use. Set
// REMOTION_BROWSER_EXECUTABLE to an installed Chrome to skip that download.

const PROJECT_ROOT = process.cwd();
export const REMOTION_ENTRY = path.join(PROJECT_ROOT, "remotion", "index.ts");
export const COMPOSITION_ID = "CaptionsLayer";

let bundled: Promise<string> | null = null;

/** Builds the Remotion bundle once per process (it takes a few seconds). */
async function serveUrl(): Promise<string> {
  bundled ??= import("@remotion/bundler").then(({ bundle }) =>
    bundle({
      entryPoint: REMOTION_ENTRY,
      publicDir: path.join(PROJECT_ROOT, "assets"),
      webpackOverride: (config) => addAppAlias(config, PROJECT_ROOT),
    }),
  );
  return bundled;
}

export type RenderLayerResult = { file: string; frames: number; seconds: number; bundle_s: number; render_s: number };

/**
 * Speed (docs/REMOTION-PLAN.md "Time"): VP9 is the slow part of a transparent render. These
 * encoder flags trade a little compression for a lot of speed (the layer is mostly empty pixels
 * and only lives a minute in the job's temp folder). Remotion already turns on -row-mt.
 */
export const FAST_VP9_ARGS = ["-deadline", "realtime", "-cpu-used", "8"] as const;

/** Adds FAST_VP9_ARGS just before the output file of Remotion's encode commands. */
export function fastVp9Override({ args }: { type: string; args: string[] }): string[] {
  if (args.length === 0 || args.includes("-deadline")) return args;
  return [...args.slice(0, -1), ...FAST_VP9_ARGS, args[args.length - 1]];
}

export async function renderGraphicsLayer(
  rawProps: GraphicsLayerProps,
  outFile: string,
  opts: { concurrency?: number | null; timeoutMs?: number; fast?: boolean } = {},
): Promise<RenderLayerResult> {
  const props = graphicsLayerPropsSchema.parse(rawProps);
  const started = Date.now();
  const { renderMedia, selectComposition } = await import("@remotion/renderer");
  const url = await serveUrl();
  const bundled = Date.now();
  const browserExecutable = readEnv("REMOTION_BROWSER_EXECUTABLE") ?? readEnv("PUPPETEER_EXECUTABLE_PATH") ?? null;
  // Every core: the layer is the only work running in this step of the edit.
  const concurrency = opts.concurrency ?? Math.max(1, os.cpus().length);
  const composition = await selectComposition({ serveUrl: url, id: COMPOSITION_ID, inputProps: props, browserExecutable });
  await renderMedia({
    serveUrl: url,
    composition,
    inputProps: props,
    outputLocation: outFile,
    codec: "vp9",
    imageFormat: "png",
    pixelFormat: "yuva420p",
    muted: true,
    overwrite: true,
    concurrency,
    timeoutInMilliseconds: opts.timeoutMs ?? 60_000,
    browserExecutable,
    licenseKey: readEnv("REMOTION_LICENSE_KEY") ?? null,
    ...(opts.fast === false ? {} : { ffmpegOverride: fastVp9Override }),
  });
  const s = (ms: number) => Math.round(ms / 100) / 10;
  return { file: outFile, frames: layerFrames(props), seconds: s(Date.now() - started), bundle_s: s(bundled - started), render_s: s(Date.now() - bundled) };
}
