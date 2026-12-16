import "server-only";
import { execFile, spawn } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { ffmpegBin, ffprobeBin } from "@/lib/clip-checks/media";
import { CUTOUT } from "@/lib/qa/config";

// The speaker cut out of their own room, for Studio Pop (owner, 16 Dec 2026: "upload ke liye
// MODNet"). MODNet (Apache-2.0, assets/models/modnet/model.onnx, run with onnxruntime-node on the
// worker's CPU: no AI service, no cost) gives a soft mask of the person on every other frame. Each
// mask is cleaned so the body never gets holes (the largest shape only, holes inside filled, the
// inside fully solid), the masks are smoothed over 5 frames (median: no flicker) and pulled in a
// little at the edge, the frames between two masks mix them, and FFmpeg writes the speaker as a
// transparent VP9 video. The caller treats any failure as "no cut-out" (lib/edit-flow.ts).

const pexec = promisify(execFile);

// ---------------------------------------------------------------------------
// Pure mask steps (tested in tests/unit/cutout.test.ts)
// ---------------------------------------------------------------------------

/**
 * One raw mask → a clean one: the largest connected shape is the speaker (anything else, a chair
 * or a lamp, goes); every hole inside it is filled; more than `innerPx` from its outline it is fully
 * solid; at its outline the soft values stay (a smooth edge). Pure; returns a new mask.
 */
export function cleanMask(raw: Uint8Array, w: number, h: number, innerPx = 4): Uint8Array {
  const n = w * h;
  const label = new Int32Array(n); // 0 = not solid, else shape number
  const queue = new Int32Array(n);
  let best = 0;
  let bestSize = 0;
  let next = 0;
  for (let start = 0; start < n; start++) {
    if (raw[start]! < 128 || label[start] !== 0) continue;
    next++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    label[start] = next;
    while (head < tail) {
      const i = queue[head++]!;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (raw[j]! >= 128 && label[j] === 0) {
            label[j] = next;
            queue[tail++] = j;
          }
        }
      }
    }
    if (tail > bestSize) {
      bestSize = tail;
      best = next;
    }
  }
  const out = new Uint8Array(n);
  if (best === 0) return out;

  // Outside = not the speaker and reachable from the border without crossing the speaker.
  const outside = new Uint8Array(n);
  let head = 0;
  let tail = 0;
  const seed = (i: number) => {
    if (label[i] !== best && outside[i] === 0) {
      outside[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (i >= w) seed(i - w);
    if (i < n - w) seed(i + w);
  }

  // Distance (in pixels, city-block) from the outside, to find the solid inside.
  const dist = new Int32Array(n);
  for (let i = 0; i < n; i++) dist[i] = outside[i] ? 0 : n;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0) dist[i] = Math.min(dist[i]!, dist[i - 1]! + 1);
      if (y > 0) dist[i] = Math.min(dist[i]!, dist[i - w]! + 1);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) dist[i] = Math.min(dist[i]!, dist[i + 1]! + 1);
      if (y < h - 1) dist[i] = Math.min(dist[i]!, dist[i + w]! + 1);
    }

  for (let i = 0; i < n; i++) {
    if (dist[i]! > innerPx) out[i] = 255; // inside: solid, holes filled
    else if (dist[i]! > 0) out[i] = Math.max(raw[i]!, label[i] === best ? 128 : 0); // the edge band keeps its softness
    else out[i] = dist[i] === 0 && hasSpeakerNear(label, best, i, w, h) ? raw[i]! : 0; // soft fringe just outside
  }
  return out;
}

/** A pixel next to the speaker's shape (its soft fringe is kept; other stray specks are not). */
function hasSpeakerNear(label: Int32Array, best: number, i: number, w: number, h: number): boolean {
  const x = i % w;
  const y = (i - x) / w;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && label[ny * w + nx] === best) return true;
    }
  return false;
}

/** The middle value of each pixel over a few masks (smooths flicker without blurring motion). Pure. */
export function medianMask(masks: Uint8Array[]): Uint8Array {
  if (masks.length === 1) return masks[0]!.slice();
  const n = masks[0]!.length;
  const out = new Uint8Array(n);
  if (masks.length === 5) {
    // The usual case: the middle of 5 without sorting (min/max steps), about 10x quicker.
    const [m0, m1, m2, m3, m4] = masks as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    for (let i = 0; i < n; i++) {
      let a = m0[i]!, b = m1[i]!, d = m3[i]!, e = m4[i]!, t: number;
      const c0 = m2[i]!;
      if (a > b) { t = a; a = b; b = t; }
      if (d > e) { t = d; d = e; e = t; }
      // The smaller of the two pairs' low ends is below 3 others: it is never the median, drop it.
      if (a > d) { t = a; a = d; d = t; t = b; b = e; e = t; }
      // a is dropped; pair the lone b with c.
      let c = c0;
      if (b > c) { t = b; b = c; c = t; }
      // Pairs (b <= c) and (d <= e): drop the smaller low end; the median is the smallest of the 3 left.
      out[i] = b < d ? (c < d ? c : d) : b < e ? b : e;
    }
    return out;
  }
  const values = new Array<number>(masks.length);
  const mid = masks.length >> 1;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < masks.length; k++) values[k] = masks[k]![i]!;
    values.sort((x, y) => x - y);
    out[i] = masks.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) >> 1;
  }
  return out;
}

/** Pulls the edge in by one pixel (the darkest of each pixel's 3x3 neighbours): no room colour on the outline. Pure. */
export function erodeMask(m: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 255;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(w - 1, Math.max(0, x + dx));
          v = Math.min(v, m[ny * w + nx]!);
        }
      }
      out[y * w + x] = v;
    }
  return out;
}

/** A mask between two (t = 0 → a, 1 → b), for the frames MODNet did not look at. Pure. */
export function mixMasks(a: Uint8Array, b: Uint8Array, t: number): Uint8Array {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i]! + (b[i]! - a[i]!) * t);
  return out;
}

/** RGB bytes → MODNet's input (channels first, -1..1). Pure. */
export function modelInput(rgb: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    x[i] = rgb[i * 3]! / 127.5 - 1;
    x[n + i] = rgb[i * 3 + 1]! / 127.5 - 1;
    x[2 * n + i] = rgb[i * 3 + 2]! / 127.5 - 1;
  }
  return x;
}

/**
 * Streams the cleaned masks of the sampled frames into one mask per video frame: sample k (frame
 * k × every) is the median of samples k-2..k+2; frames in between mix the two samples around them;
 * frames after the last sample keep it. `push` each sample in order, then `end`. Pure (no I/O).
 */
export function createMaskTimeline(input: { frames: number; every: number; window: number; w: number; h: number; emit: (mask: Uint8Array) => Promise<void> }) {
  const half = input.window >> 1;
  const raw = new Map<number, Uint8Array>();
  const done = new Map<number, Uint8Array>();
  let samples = 0;
  let emitted = 0;
  let finalised = -1;
  const finalise = (k: number, last: number) => {
    const group: Uint8Array[] = [];
    for (let j = Math.max(0, k - half); j <= Math.min(last, k + half); j++) group.push(raw.get(j)!);
    done.set(k, erodeMask(medianMask(group), input.w, input.h));
    finalised = k;
    raw.delete(k - half);
  };
  /** Emits every frame whose sample(s) are ready; at the end every frame (after the last sample: it held). */
  const flush = async (end: boolean) => {
    while (emitted < input.frames) {
      const s = emitted / input.every;
      let k = Math.floor(s);
      let t = s - k;
      if (end && k >= samples - 1) {
        k = samples - 1;
        t = 0;
      } else if (k + (t > 0 ? 1 : 0) > finalised) break;
      const a = done.get(k)!;
      await input.emit(t > 0 ? mixMasks(a, done.get(k + 1)!, t) : a);
      emitted++;
      if (k >= 1) done.delete(k - 1);
    }
  };
  return {
    async push(mask: Uint8Array) {
      raw.set(samples, mask);
      samples++;
      const k = samples - 1 - half;
      if (k >= 0) {
        finalise(k, samples - 1);
        await flush(false);
      }
    },
    /** After the last sample: the rest of the frames. Returns how many frames were emitted in all. */
    async end() {
      if (samples === 0) throw new Error("no frames were read for the cut-out");
      for (let k = finalised + 1; k < samples; k++) finalise(k, samples - 1);
      await flush(true);
      return emitted;
    },
  };
}

// ---------------------------------------------------------------------------
// The worker side: ffmpeg in, MODNet, ffmpeg out
// ---------------------------------------------------------------------------

type Session = { run: (rgb: Uint8Array) => Promise<Uint8Array> };

/** MODNet on this machine's CPU (onnxruntime-node, loaded only when a cut-out is made). */
async function loadModnet(w: number, h: number): Promise<Session> {
  const ort = await import("onnxruntime-node");
  const os = await import("node:os");
  const session = await ort.InferenceSession.create(path.join(process.cwd(), "assets/models/modnet/model.onnx"), {
    executionProviders: ["cpu"],
    intraOpNumThreads: Math.max(1, os.cpus().length),
  });
  const inputName = session.inputNames[0]!;
  const outputName = session.outputNames[0]!;
  return {
    async run(rgb) {
      const result = await session.run({ [inputName]: new ort.Tensor("float32", modelInput(rgb, w, h), [1, 3, h, w]) });
      const alpha = result[outputName]!.data as Float32Array;
      const mask = new Uint8Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = Math.round(Math.min(1, Math.max(0, alpha[i]!)) * 255);
      return mask;
    },
  };
}

/** The video's frame count and rate (ffprobe counts the packets: exact, and quick). */
async function frameInfo(file: string, timeoutS: number): Promise<{ frames: number; rate: string; fps: number }> {
  const { stdout } = await pexec(
    ffprobeBin(),
    ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets,r_frame_rate", "-of", "json", file],
    { timeout: timeoutS * 1000, windowsHide: true },
  );
  const stream = (JSON.parse(stdout) as { streams?: { nb_read_packets?: string; r_frame_rate?: string }[] }).streams?.[0];
  const frames = Number(stream?.nb_read_packets);
  const rate = stream?.r_frame_rate ?? "30/1";
  const [a, b] = rate.split("/").map(Number);
  const fps = b ? a! / b : Number(a);
  if (!Number.isFinite(frames) || frames <= 0 || !Number.isFinite(fps) || fps <= 0) throw new Error("the video's frames could not be counted");
  return { frames, rate, fps };
}

/**
 * The speaker of `file` cut out as `<workDir>/person.webm` (transparent VP9, CUTOUT.out_w x out_h,
 * the same frames as the video). Throws on any failure or after CUTOUT.timeout_s; the caller then
 * keeps the video's own background.
 */
export async function cutOutSpeaker(file: string, workDir: string, opts: { onProgress?: (fraction: number) => void } = {}): Promise<string> {
  const started = Date.now();
  const { model_w: w, model_h: h } = CUTOUT;
  const info = await frameInfo(file, 60);
  const every = Math.max(1, Math.round(info.fps / CUTOUT.mask_fps));
  const output = path.join(workDir, "person.webm");
  const modnet = await loadModnet(w, h);

  // Every `every`-th frame, small, as raw RGB.
  const decoder = spawn(
    ffmpegBin(),
    ["-nostdin", "-v", "error", "-i", file, "-an", "-vf", `select='not(mod(n\\,${every}))',scale=${w}:${h}:flags=area`, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
    { windowsHide: true },
  );
  // The video + one mask per frame → the transparent speaker.
  const encoder = spawn(
    ffmpegBin(),
    [
      "-nostdin", "-y", "-v", "error",
      "-i", file,
      "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${w}x${h}`, "-r", info.rate, "-i", "pipe:0",
      "-filter_complex",
      `[1:v]scale=${CUTOUT.out_w}:${CUTOUT.out_h}:flags=bicubic,gblur=sigma=1.2[m];[0:v]scale=${CUTOUT.out_w}:${CUTOUT.out_h}:flags=lanczos,format=yuv420p[v];[v][m]alphamerge,format=yuva420p[out]`,
      "-map", "[out]", "-an",
      "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", "-crf", "28", "-b:v", "0",
      output,
    ],
    { windowsHide: true },
  );
  const stderr = { decoder: "", encoder: "" };
  decoder.stderr.on("data", (d: Buffer) => (stderr.decoder = (stderr.decoder + d.toString()).slice(-2000)));
  encoder.stderr.on("data", (d: Buffer) => (stderr.encoder = (stderr.encoder + d.toString()).slice(-2000)));
  const exited = (child: typeof decoder) => new Promise<number | null>((resolve) => child.on("close", resolve));
  const encoderDone = exited(encoder);
  const decoderDone = exited(decoder);
  encoder.stdin.on("error", () => undefined); // the encoder may stop reading after the last video frame

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    decoder.kill("SIGKILL");
    encoder.kill("SIGKILL");
  }, CUTOUT.timeout_s * 1000);

  try {
    const timeline = createMaskTimeline({
      frames: info.frames,
      every,
      window: CUTOUT.median_frames,
      w,
      h,
      emit: async (mask) => {
        if (encoder.stdin.destroyed) return;
        if (!encoder.stdin.write(mask)) await new Promise<void>((resolve) => encoder.stdin.once("drain", resolve));
      },
    });
    const samplesExpected = Math.ceil(info.frames / every);
    const frameBytes = w * h * 3;
    let pending: Buffer = Buffer.alloc(0);
    let samples = 0;
    for await (const chunk of decoder.stdout as AsyncIterable<Buffer>) {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= frameBytes) {
        const rgb = new Uint8Array(pending.subarray(0, frameBytes));
        pending = pending.subarray(frameBytes);
        await timeline.push(cleanMask(await modnet.run(rgb), w, h));
        samples++;
        opts.onProgress?.(Math.min(1, samples / samplesExpected));
      }
      if (timedOut) break;
    }
    if (timedOut) throw new Error(`the cut-out took longer than ${CUTOUT.timeout_s} s`);
    const decoderCode = await decoderDone;
    if (decoderCode !== 0) throw new Error(`ffmpeg could not read the video (${stderr.decoder.trim().slice(-300)})`);
    await timeline.end();
    encoder.stdin.end();
    const encoderCode = await encoderDone;
    if (timedOut) throw new Error(`the cut-out took longer than ${CUTOUT.timeout_s} s`);
    if (encoderCode !== 0) throw new Error(`ffmpeg could not write the cut-out (${stderr.encoder.trim().slice(-300)})`);
    console.info(`[cutout] frames=${info.frames} masks=${samples} every=${every} in ${Math.round((Date.now() - started) / 1000)} s`);
    return output;
  } finally {
    clearTimeout(timer);
    if (decoder.exitCode === null) decoder.kill("SIGKILL");
    if (encoder.exitCode === null) encoder.kill("SIGKILL");
  }
}
