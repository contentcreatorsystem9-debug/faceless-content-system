import "server-only";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { FfmpegRunner } from "@/lib/edit-flow";
import { TEMPLATE_H, TEMPLATE_W, type FaceFit } from "@/lib/templates";
import { TRACK_FPS, type SpeakerTrack, type TrackFace } from "@/lib/speaker-track";

// Where the speaker's face is in a video (owner, 11 Dec 2026: on some videos the template circle
// shows only part of the face). A few frames are read with ffmpeg and a small free face finder
// (@vladmandic/face-api, MIT, its 190 KB model in assets/models/face) looks at them on this
// machine: no AI service, no cost. The answer is in the template's terms: the face's centre and
// height on the 1080x1920 face picture (the video covering the screen, as TemplateReel draws it).
// Any failure, or a face on too few frames, = null: the template then places the face as designed.

/** Frames looked at, spread over the video (not the very start or end). */
const FRAMES = 6;
/** A face must be found on at least this many frames. */
const MIN_FRAMES = 3;
/** Width the frames are read at (the finder works on small pictures). */
const READ_W = 360;
const SCORE_MIN = 0.5;

export type FaceBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
};
/** Looks at one RGB picture; boxes in that picture's pixels. */
export type FaceDetector = (rgb: Uint8Array, width: number, height: number) => Promise<FaceBox[]>;

/** The video's own width and height from ffmpeg's log ("Video: h264 ..., 1080x1920"). Pure. */
export function videoSizeFromLog(stderr: string): { w: number; h: number } | null {
  const line = stderr.split("\n").find((l) => /Stream #\d+:\d+.*Video:/.test(l));
  const m = line?.match(/,\s*(\d{2,5})x(\d{2,5})[\s,[]/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/**
 * The face on the 1080x1920 picture from the boxes found on each frame (the biggest sure face per
 * frame; the middle value of each number, so one odd frame changes nothing). Pure.
 */
export function faceFitFrom(frames: FaceBox[][], read: { w: number; h: number }): FaceFit | null {
  const best = frames.map((boxes) => boxes.filter((b) => b.score >= SCORE_MIN).sort((a, b) => b.width * b.height - a.width * a.height)[0]).filter((b): b is FaceBox => Boolean(b));
  if (best.length < MIN_FRAMES) return null;
  // The face picture covers the screen (object-fit: cover), centred.
  const scale = Math.max(TEMPLATE_W / read.w, TEMPLATE_H / read.h);
  const offX = (TEMPLATE_W - read.w * scale) / 2;
  const offY = (TEMPLATE_H - read.h * scale) / 2;
  const round = (n: number) => Math.round(n);
  return {
    x: round(offX + median(best.map((b) => b.x + b.width / 2)) * scale),
    y: round(offY + median(best.map((b) => b.y + b.height / 2)) * scale),
    size: round(median(best.map((b) => b.height)) * scale),
  };
}

/** Reads the frames and finds the face. Never throws: null when anything goes wrong. */
export async function findFace(
  file: string,
  durationS: number,
  deps: {
    ffmpeg: FfmpegRunner;
    workDir: string;
    detect?: FaceDetector;
    timeoutS?: number;
  },
): Promise<FaceFit | null> {
  try {
    const detect = deps.detect ?? (await localDetector());
    const timeoutS = deps.timeoutS ?? 60;
    // The video's own size, from ffmpeg's log of one decoded frame.
    const probe = await deps.ffmpeg(["-nostdin", "-hide_banner", "-loglevel", "info", "-i", file, "-frames:v", "1", "-an", "-f", "null", "-"], { timeoutS });
    const size = videoSizeFromLog(probe.stderr);
    if (!size) return null;
    const readH = Math.max(2, Math.round((READ_W * size.h) / size.w / 2) * 2);
    const frames: FaceBox[][] = [];
    for (let i = 0; i < FRAMES; i++) {
      const at = Math.max(0, durationS) * ((i + 1) / (FRAMES + 1));
      const out = path.join(deps.workDir, `face-${i}.rgb`);
      await deps.ffmpeg(
        [
          "-nostdin",
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-ss",
          at.toFixed(2),
          "-i",
          file,
          "-frames:v",
          "1",
          "-an",
          "-vf",
          `scale=${READ_W}:${readH}`,
          "-f",
          "rawvideo",
          "-pix_fmt",
          "rgb24",
          out,
        ],
        { timeoutS },
      );
      const rgb = new Uint8Array(await readFile(out));
      await rm(out, { force: true });
      if (rgb.length !== READ_W * readH * 3) continue;
      frames.push(await detect(rgb, READ_W, readH));
    }
    return faceFitFrom(frames, { w: READ_W, h: readH });
  } catch (error) {
    console.warn(`[face] not found: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** The biggest sure face of one frame in 1080x1920 screen terms (the picture covers the screen, centred). Pure. */
export function screenFace(boxes: FaceBox[], read: { w: number; h: number }): TrackFace {
  const best = boxes.filter((b) => b.score >= SCORE_MIN).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!best) return null;
  const scale = Math.max(TEMPLATE_W / read.w, TEMPLATE_H / read.h);
  const offX = (TEMPLATE_W - read.w * scale) / 2;
  const offY = (TEMPLATE_H - read.h * scale) / 2;
  return {
    x: Math.round(offX + (best.x + best.width / 2) * scale),
    y: Math.round(offY + (best.y + best.height / 2) * scale),
    size: Math.round(best.height * scale),
  };
}

/**
 * Reads a whole video as small RGB frames at `fps` in ONE ffmpeg pass (`width` wide, the height
 * kept in proportion, or exactly `height` when given). Throws on failure.
 */
export async function readFrames(
  file: string,
  deps: { ffmpeg: FfmpegRunner; workDir: string; timeoutS?: number },
  opts: { fps: number; width: number; height?: number; name: string },
): Promise<{ frames: Uint8Array[]; w: number; h: number }> {
  const timeoutS = deps.timeoutS ?? 120;
  let h = opts.height;
  if (h === undefined) {
    const probe = await deps.ffmpeg(["-nostdin", "-hide_banner", "-loglevel", "info", "-i", file, "-frames:v", "1", "-an", "-f", "null", "-"], { timeoutS });
    const size = videoSizeFromLog(probe.stderr);
    if (!size) throw new Error("the video size could not be read");
    h = Math.max(2, Math.round((opts.width * size.h) / size.w / 2) * 2);
  }
  const out = path.join(deps.workDir, `${opts.name}.rgb`);
  await deps.ffmpeg(
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", file, "-an", "-vf", `fps=${opts.fps},scale=${opts.width}:${h}`, "-f", "rawvideo", "-pix_fmt", "rgb24", out],
    { timeoutS },
  );
  const all = new Uint8Array(await readFile(out));
  await rm(out, { force: true });
  const size = opts.width * h * 3;
  const frames: Uint8Array[] = [];
  for (let at = 0; at + size <= all.length; at += size) frames.push(all.subarray(at, at + size));
  return { frames, w: opts.width, h };
}

/**
 * The speaker's face two times a second over the whole video (lib/speaker-track.ts decides which
 * parts show the speaker). Never throws: null when anything goes wrong (then nothing is taken away).
 */
export async function trackSpeaker(
  file: string,
  deps: { ffmpeg: FfmpegRunner; workDir: string; detect?: FaceDetector; timeoutS?: number },
): Promise<SpeakerTrack | null> {
  try {
    const detect = deps.detect ?? (await localDetector());
    const read = await readFrames(file, deps, { fps: TRACK_FPS, width: READ_W, name: "speaker-track" });
    const faces: TrackFace[] = [];
    for (const rgb of read.frames) faces.push(screenFace(await detect(rgb, read.w, read.h), read));
    if (faces.length === 0) return null;
    return { step_s: 1 / TRACK_FPS, faces };
  } catch (error) {
    console.warn(`[face] speaker track failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

let loaded: Promise<FaceDetector> | null = null;

/** The free face finder, loaded once per worker (TensorFlow.js on the CPU, no native parts). */
function localDetector(): Promise<FaceDetector> {
  loaded ??= (async () => {
    const tf = await import("@tensorflow/tfjs");
    const faceapi = await import("@vladmandic/face-api/dist/face-api.node-wasm.js");
    await tf.setBackend("cpu");
    await tf.ready();
    await faceapi.nets.tinyFaceDetector.loadFromDisk(path.join(process.cwd(), "assets/models/face"));
    const options = new faceapi.TinyFaceDetectorOptions({
      inputSize: 320,
      scoreThreshold: SCORE_MIN,
    });
    return async (rgb: Uint8Array, width: number, height: number) => {
      const picture = tf.tensor3d(rgb, [height, width, 3], "int32");
      try {
        const found = await faceapi.detectAllFaces(picture as never, options);
        return found.map((f) => ({
          x: f.box.x,
          y: f.box.y,
          width: f.box.width,
          height: f.box.height,
          score: f.score,
        }));
      } finally {
        picture.dispose();
      }
    };
  })();
  loaded.catch(() => {
    loaded = null;
  });
  return loaded;
}
