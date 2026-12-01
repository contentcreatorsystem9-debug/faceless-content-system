// The Remotion captions layer through the REAL ffmpeg (docs/REMOTION-PLAN.md step 5), without Chrome:
// a small transparent VP9 "layer" made by ffmpeg stands in for Remotion's output. Proves the final
// command keeps the layer's alpha (libvpx-vp9 decoder) and lays it exactly at the caption band.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ffmpegBin } from "@/lib/clip-checks/media";
import { buildEditArgs, notYetApplied } from "@/lib/edit";
import { captionFontsDir, runFfmpeg } from "@/lib/edit-flow";
import { GRAPHICS_LAYER } from "@/lib/graphics-layer";
import { hasFfmpeg, makeLandscapeInput } from "@/tests/helpers/ffmpeg-local";

const FFMPEG = hasFfmpeg();
const BAND = GRAPHICS_LAYER.band;
let root: string;

/** One pixel (R, G, B) of the frame at t seconds. */
function pixel(file: string, t: number, x: number, y: number): [number, number, number] {
  const out = execFileSync(ffmpegBin(), [
    "-nostdin", "-loglevel", "error", "-ss", String(t), "-i", file, "-frames:v", "1",
    "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
  ]);
  return [out[0], out[1], out[2]];
}

beforeAll(async () => {
  if (!FFMPEG) return;
  root = await mkdtemp(path.join(os.tmpdir(), "remotion-overlay-it-"));
  makeLandscapeInput(path.join(root, "raw.mp4"), 4);
  // A transparent band with one solid red box in the middle: what a captions layer looks like.
  execFileSync(ffmpegBin(), [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    // Red everywhere, but alpha 255 only inside the box (x 440-639, y 130-229) and 0 elsewhere.
    "-f", "lavfi", "-i", `color=c=red:s=${GRAPHICS_LAYER.width}x${BAND.height}:r=30:d=4,format=yuva420p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(between(X,440,639)*between(Y,130,229),255,0)'`,
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0",
    path.join(root, "layer.webm"),
  ]);
}, 120_000);

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe.skipIf(!FFMPEG)("Remotion layer overlay with the real ffmpeg", () => {
  it("the layer's opaque pixels land in the caption band; its transparent pixels show the video", async () => {
    const extras = { graphics_layer: { path: path.join(root, "layer.webm"), top_y: BAND.top }, faststart: true };
    const args = buildEditArgs({
      input: path.join(root, "raw.mp4"),
      output: path.join(root, "final.mp4"),
      captionsPath: path.join(root, "unused.ass"), // not read: the layer replaces the .ass captions
      fontsDir: captionFontsDir(),
      durationS: 4,
      extras,
    });
    expect(notYetApplied(extras, args)).toEqual([]);
    await runFfmpeg(args, { timeoutS: 300 });
    const final = path.join(root, "final.mp4");
    expect((await stat(final)).size).toBeGreaterThan(10_000);

    // Centre of the red box: band top + 130 + 50.
    const [r, g, b] = pixel(final, 2, 540, BAND.top + 180);
    expect(r).toBeGreaterThan(200);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(60);
    // A transparent part of the band: the video shows through (not the layer's black, not red).
    const clear = pixel(final, 2, 100, BAND.top + 40);
    expect(clear[0] + clear[1] + clear[2]).toBeGreaterThan(60);
    expect(clear[0] > 200 && clear[1] < 60 && clear[2] < 60).toBe(false);
    // Above the band: never touched by the layer.
    const above = pixel(final, 2, 540, BAND.top - 20);
    expect(above[0] > 200 && above[1] < 60 && above[2] < 60).toBe(false);
  }, 300_000);
});
