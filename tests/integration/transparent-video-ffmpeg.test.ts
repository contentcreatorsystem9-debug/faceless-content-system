import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CUTOUT } from "@/lib/qa/config";
import { alphaPersonArgs, flattenTransparentArgs, isWebmBytes, probeAlpha } from "@/lib/transparent-video";
import { hasFfmpeg } from "@/tests/helpers/ffmpeg-local";

// Studio Pop part 3 with the REAL local ffmpeg: a stand-in for HeyGen's transparent render (a
// VP9 WebM with alpha: a red "speaker" box on nothing, plus a tone) becomes (1) a plain MP4 on the
// studio colour with the sound kept and (2) the transparent speaker at the cut-out size.
// Local programs only: no network, nothing paid, HeyGen never called.

const FFMPEG = hasFfmpeg();
let dir = "";
let webm = "";

/** One RGBA pixel of frame 0 (decoded with libvpx so the alpha survives). */
function pixel(file: string, x: number, y: number, alpha: boolean): number[] {
  const out = execFileSync("ffmpeg", [
    "-v", "error", ...(alpha ? ["-c:v", "libvpx-vp9"] : []), "-i", file, "-frames:v", "1",
    "-vf", `crop=2:2:${x}:${y},format=rgba`, "-f", "rawvideo", "pipe:1",
  ]);
  return [...out.subarray(0, 4)];
}

beforeAll(async () => {
  if (!FFMPEG) return;
  dir = await mkdtemp(path.join(os.tmpdir(), "transparent-"));
  webm = path.join(dir, "raw.webm");
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=black@0.0:s=540x960:r=30:d=2,format=yuva420p,drawbox=x=170:y=300:w=200:h=400:color=red@1.0:t=fill:replace=1",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "0", "-crf", "30", "-deadline", "realtime",
    "-c:a", "libopus", "-shortest", webm,
  ]);
});
afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("isWebmBytes", () => {
  it("knows a WebM by its first 4 bytes and an MP4 is not one", () => {
    expect(isWebmBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0]))).toBe(true);
    expect(isWebmBytes(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]))).toBe(false);
    expect(isWebmBytes(new Uint8Array([0x1a, 0x45]))).toBe(false);
  });

  it("both builders read with libvpx-vp9 (FFmpeg's own VP9 decoder drops the alpha)", () => {
    for (const args of [flattenTransparentArgs({ input: "a.webm", output: "b.mp4" }), alphaPersonArgs({ input: "a.webm", output: "p.webm" })]) {
      expect(args.indexOf("libvpx-vp9")).toBeLessThan(args.indexOf("-i"));
    }
  });
});

describe.skipIf(!FFMPEG)("a transparent render with the real ffmpeg", () => {
  it("the stand-in really is a WebM with alpha", async () => {
    expect(isWebmBytes(new Uint8Array(await readFile(webm)))).toBe(true);
    expect(await probeAlpha(webm)).toBe(true);
  });

  it("flattened: an opaque H.264 MP4, studio colour where nothing was, the speaker kept, sound kept", async () => {
    const mp4 = path.join(dir, "raw.mp4");
    execFileSync("ffmpeg", flattenTransparentArgs({ input: webm, output: mp4 }));
    const streams = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,pix_fmt", "-of", "csv=p=0", mp4]).toString();
    expect(streams).toContain("h264,yuv420p");
    expect(streams).toContain("aac");
    expect(await probeAlpha(mp4)).toBe(false);
    const [r, g, b] = pixel(mp4, 20, 20, false);
    const want = [0xe9, 0xe5, 0xdf];
    expect(CUTOUT.backdrop).toBe("0xE9E5DF");
    [r, g, b].forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThanOrEqual(6));
    const [sr, sg, sb] = pixel(mp4, 270, 500, false);
    expect(sr).toBeGreaterThan(200);
    expect(sg).toBeLessThan(60);
    expect(sb).toBeLessThan(60);
  });

  it("the speaker alone: transparent VP9 at the cut-out size, see-through around, solid on the speaker", async () => {
    const person = path.join(dir, "person.webm");
    execFileSync("ffmpeg", alphaPersonArgs({ input: webm, output: person }));
    expect(await probeAlpha(person)).toBe(true);
    const size = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", person]).toString().trim();
    expect(size).toBe(`${CUTOUT.out_w},${CUTOUT.out_h}`);
    expect(pixel(person, 10, 10, true)[3]).toBeLessThan(20);
    expect(pixel(person, 360, 660, true)[3]).toBeGreaterThan(235);
  });
});
