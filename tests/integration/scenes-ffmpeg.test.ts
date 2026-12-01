// The scenes video through the REAL ffmpeg, without Chrome: a solid-colour 1080x1920 "picture" made
// by ffmpeg stands in for Remotion's silent scenes video (lib/scenes-render.ts). Proves the final
// command shows the scenes picture (not the raw video), keeps the raw video's voice, and adds the
// AI label on top, with the publish guard satisfied.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ffmpegBin, ffprobeBin } from "@/lib/clip-checks/media";
import { buildEditArgs, EDIT_OVERLAYS, notYetApplied } from "@/lib/edit";
import { captionFontsDir, runFfmpeg } from "@/lib/edit-flow";
import { hasFfmpeg, makeLandscapeInput } from "@/tests/helpers/ffmpeg-local";

const FFMPEG = hasFfmpeg();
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
  root = await mkdtemp(path.join(os.tmpdir(), "scenes-it-"));
  makeLandscapeInput(path.join(root, "raw.mp4"), 4);
  // The "scenes picture": solid blue, silent, 1080x1920 at 30 fps (what Remotion writes).
  execFileSync(ffmpegBin(), [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x0000FF:s=1080x1920:r=30:d=4",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", path.join(root, "scenes.mp4"),
  ]);
}, 120_000);

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe.skipIf(!FFMPEG)("scenes video with the real ffmpeg", () => {
  it("shows the scenes picture, keeps the voice, draws the AI label; the guard is satisfied", async () => {
    const extras = { scenes_video: { path: path.join(root, "scenes.mp4") }, ai_label: true, faststart: true };
    const args = buildEditArgs({
      input: path.join(root, "raw.mp4"),
      output: path.join(root, "final.mp4"),
      captionsPath: path.join(root, "unused.ass"), // not read: the captions are inside the scenes picture
      fontsDir: captionFontsDir(),
      durationS: 4,
      extras,
    });
    expect(notYetApplied(extras, args)).toEqual([]);
    await runFfmpeg(args, { timeoutS: 300 });
    const final = path.join(root, "final.mp4");
    expect((await stat(final)).size).toBeGreaterThan(10_000);

    // The picture is the scenes video (blue), not the raw video.
    const [r, g, b] = pixel(final, 2, 540, 1500);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(40);
    expect(g).toBeLessThan(40);
    // The AI label's dark box is drawn on top, where lib/edit.ts puts it.
    const l = EDIT_OVERLAYS.label;
    const [lr, lg, lb] = pixel(final, 2, l.x - l.pad + 2, l.y + 2);
    expect(lb).toBeLessThan(200);
    expect(lr + lg).toBeLessThan(60);

    // 1080x1920 video plus the raw video's sound.
    const probe = execFileSync(ffprobeBin(), ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "csv=p=0", final]).toString();
    expect(probe).toMatch(/video,1080,1920/);
    expect(probe).toMatch(/audio/);
  });
});
