import path from "node:path";
import { readFile, rm } from "node:fs/promises";

// Black Studio (22 Dec 2026): a stock clip that is itself almost black looks like an empty frame on a
// black background. Its light is measured by FFmpeg (no AI, a fraction of a second), and a part that
// has brighter pictures does not show the dark ones. The same goes for a clip filmed for a green screen
// (23 Dec 2026: people as black shapes on pure green).

type Ffmpeg = (args: string[], opts: { timeoutS: number }) => Promise<unknown>;

/** Average light (0-255) at or under which a picture counts as black (a dim room measured 29, a night bedroom 5). */
export const DARK_LIGHT = 16;
/** The share of pure screen green from which a picture is a green-screen clip (grass and leaves are never that pure). */
export const GREEN_SHARE = 0.03;
/** The seconds a card shows of its clip. */
const SEEN_S = 2.5;

export type ClipLook = { light: number; green: number };

/** Average light (0-255) and the share of screen green in raw RGB pixels. Pure. */
export function lookOfPixels(rgb: Uint8Array): ClipLook | null {
  const n = Math.floor(rgb.length / 3);
  if (!n) return null;
  let light = 0;
  let green = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const [r, g, b] = [rgb[i]!, rgb[i + 1]!, rgb[i + 2]!];
    light += 0.299 * r + 0.587 * g + 0.114 * b;
    if (g - Math.max(r, b) > 90) green++;
  }
  return { light: light / n, green: green / n };
}

/** What a card shows of this picture; null = not measured. */
export async function clipLook(file: string, still: boolean, deps: { ffmpeg: Ffmpeg; workDir: string; name: string }): Promise<ClipLook | null> {
  const out = path.join(deps.workDir, `${deps.name}-light.raw`);
  try {
    await deps.ffmpeg(
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...(still ? [] : ["-t", String(SEEN_S)]), "-i", file, "-an", "-vf", `${still ? "" : "fps=4,"}scale=32:32,format=rgb24`, "-f", "rawvideo", out],
      { timeoutS: 30 },
    );
    const look = lookOfPixels(new Uint8Array(await readFile(out)));
    await rm(out, { force: true });
    return look;
  } catch {
    return null;
  }
}

/** The pictures a part shows: green-screen clips and (on black) dark ones left out, unless nothing else is there. Pure. */
export function goodPictures(labels: string[], looks: Record<string, ClipLook | null>, onBlack: boolean): string[] {
  const clean = labels.filter((l) => (looks[l]?.green ?? 0) < GREEN_SHARE);
  const rest = clean.length ? clean : labels;
  const bright = onBlack ? rest.filter((l) => (looks[l]?.light ?? 255) > DARK_LIGHT) : rest;
  return bright.length ? bright : rest;
}
