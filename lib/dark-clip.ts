import path from "node:path";
import { readFile, rm } from "node:fs/promises";

// Black Studio (22 Dec 2026): a stock clip that is itself almost black looks like an empty frame on a
// black background. Its light is measured by FFmpeg (no AI, a fraction of a second), and a part that
// has brighter pictures does not show the dark ones.

type Ffmpeg = (args: string[], opts: { timeoutS: number }) => Promise<unknown>;

/** Average light (0-255) at or under which a picture counts as black (a dim room measured 29, a night bedroom 5). */
export const DARK_LIGHT = 16;
/** The seconds a card shows of its clip. */
const SEEN_S = 2.5;

/** The average light (0-255) of what a card shows of this picture; null = not measured. */
export async function clipLight(file: string, still: boolean, deps: { ffmpeg: Ffmpeg; workDir: string; name: string }): Promise<number | null> {
  const out = path.join(deps.workDir, `${deps.name}-light.raw`);
  try {
    await deps.ffmpeg(
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...(still ? [] : ["-t", String(SEEN_S)]), "-i", file, "-an", "-vf", `${still ? "" : "fps=4,"}scale=32:32,format=gray`, "-f", "rawvideo", out],
      { timeoutS: 30 },
    );
    const light = new Uint8Array(await readFile(out));
    await rm(out, { force: true });
    return light.length ? light.reduce((sum, v) => sum + v, 0) / light.length : null;
  } catch {
    return null;
  }
}

/** The pictures a part shows: the dark ones left out, unless nothing brighter is there. Pure. */
export function brightEnough(labels: string[], light: Record<string, number | null>): string[] {
  const bright = labels.filter((l) => (light[l] ?? 255) > DARK_LIGHT);
  return bright.length ? bright : labels;
}
