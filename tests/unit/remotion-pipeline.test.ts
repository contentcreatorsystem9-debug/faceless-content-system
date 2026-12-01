// Remotion captions layer in the edit pipeline (docs/REMOTION-PLAN.md steps 4-6):
// the ffmpeg command, the publish guard, Gate 4, the job setting and the speed flags.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildEditArgs, layerOverlay, notYetApplied, videoFilterGraph } from "@/lib/edit";
import { FAST_VP9_ARGS, fastVp9Override } from "@/lib/graphics-render";

afterEach(() => {
  vi.unstubAllEnvs();
});

const base = {
  input: "/tmp/job/raw.mp4",
  output: "/tmp/job/final.mp4",
  captionsPath: "/tmp/job/captions.ass",
  fontsDir: "/app/assets/fonts",
  durationS: 6,
};
const LAYER = { path: "/tmp/job/captions-layer.webm", top_y: 1150 };
const graphOf = (args: string[]) => args[args.indexOf("-filter_complex") + 1];

describe("videoFilterGraph with the Remotion layer", () => {
  it("lays the layer over the video at the band's y instead of burning the .ass captions", () => {
    const graph = videoFilterGraph("/tmp/job/captions.ass", "/app/assets/fonts", { layer: { input: 1, top_y: 1150 } });
    expect(graph).toBe(`[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30[base];[base]${layerOverlay(1, 1150)}[vout]`);
    expect(graph).not.toContain("subtitles=");
  });

  it("the AI label and trial marks still go on top of the layer; b-roll stays underneath", () => {
    const graph = videoFilterGraph("/tmp/job/captions.ass", "/app/assets/fonts", {
      broll: [{ input: 1, start_s: 2, duration_s: 2 }],
      aiLabel: true,
      watermark: true,
      layer: { input: 3, top_y: 1150 },
    });
    const overlayAt = graph.indexOf(layerOverlay(3, 1150));
    const brollAt = graph.indexOf("overlay=enable='between(t,");
    const labelAt = graph.indexOf("drawtext=");
    expect(brollAt).toBeGreaterThan(-1);
    expect(overlayAt).toBeGreaterThan(brollAt);
    expect(labelAt).toBeGreaterThan(overlayAt);
    expect(graph.endsWith("[vout]")).toBe(true);
  });
});

describe("buildEditArgs with the Remotion layer", () => {
  it("adds the layer as the last input, decoded with libvpx-vp9 (keeps the alpha channel)", () => {
    const args = buildEditArgs({ ...base, extras: { music: { path: "/tmp/job/bed.m4a" }, graphics_layer: LAYER } });
    const inputs = args.flatMap((a, i) => (a === "-i" ? [args[i + 1]] : []));
    expect(inputs).toEqual(["/tmp/job/raw.mp4", "/tmp/job/bed.m4a", LAYER.path]);
    expect(args.slice(args.indexOf(LAYER.path) - 3, args.indexOf(LAYER.path) + 1)).toEqual(["-c:v", "libvpx-vp9", "-i", LAYER.path]);
    expect(graphOf(args)).toContain(layerOverlay(2, 1150));
  });

  it("refuses a relative layer path", () => {
    expect(() => buildEditArgs({ ...base, extras: { graphics_layer: { path: "layer.webm", top_y: 1150 } } })).toThrow("absolute");
  });
});

describe("publish guard: the layer must really be in the command", () => {
  it("applied → nothing missing", () => {
    const extras = { graphics_layer: LAYER, faststart: true };
    expect(notYetApplied(extras, buildEditArgs({ ...base, extras }))).toEqual([]);
  });

  it("asked for but the command burns .ass captions (or drops the input) → 'graphics_layer'", () => {
    const extras = { graphics_layer: LAYER };
    const withoutLayer = buildEditArgs({ ...base, extras: {} });
    expect(notYetApplied(extras, withoutLayer)).toEqual(["graphics_layer"]);
    const args = buildEditArgs({ ...base, extras });
    const tampered = args.map((a) => (a === graphOf(args) ? a.replace(/overlay=0:1150/, "overlay=0:0") : a));
    expect(notYetApplied(extras, tampered)).toEqual(["graphics_layer"]);
  });
});

describe("Gate 4 and the job setting", () => {
  it("CAPTION_RENDERER=remotion turns the layer on for new edit jobs; anything else keeps .ass", async () => {
    const { editJobFor } = await import("@/lib/qa/pipeline");
    const ctx = {
      video: { id: "90000000-0000-4000-8000-000000000001", raw_path: "raw/b/v.mp4", ai_label: true, watermark: false, edit_manifest: null },
      script: { display_text: "Hi there", edit_plan: { broll_moments: [] }, hook: "Hi", cta: "Bye", broll_keywords: [] },
      post: { format: "talking" },
      brand: { niche: "coach" },
    } as unknown as Parameters<typeof editJobFor>[0];
    expect(editJobFor(ctx).captionRenderer).toBe("ass");
    vi.stubEnv("CAPTION_RENDERER", "remotion");
    expect(editJobFor(ctx).captionRenderer).toBe("remotion");
    vi.stubEnv("CAPTION_RENDERER", "Remotion");
    expect(editJobFor(ctx).captionRenderer).toBe("ass");
  });
});

describe("speed: fast VP9 flags", () => {
  it("are added just before the output file, once", () => {
    const args = ["-i", "frames", "-c:v", "libvpx-vp9", "-row-mt", "1", "/tmp/out.webm"];
    const fast = fastVp9Override({ type: "stitcher", args });
    expect(fast).toEqual(["-i", "frames", "-c:v", "libvpx-vp9", "-row-mt", "1", ...FAST_VP9_ARGS, "/tmp/out.webm"]);
    expect(fastVp9Override({ type: "stitcher", args: fast })).toEqual(fast);
    expect(fastVp9Override({ type: "pre-stitcher", args: [] })).toEqual([]);
  });
});
