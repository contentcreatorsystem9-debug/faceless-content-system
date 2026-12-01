// `npm run remotion:sample` (by hand, laptop only): renders the Remotion captions
// layer for the fixture script + transcript into ../logs/remotion-sample/, then
// lays it over the fixture video with ffmpeg so you can watch the result.
// No network: Remotion's local bundle server only (localhost). Uses an installed
// Chrome when REMOTION_BROWSER_EXECUTABLE is set (else Remotion downloads one).
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import script from "@/tests/fixtures/stt/sample-script.json";
import fixture from "@/tests/fixtures/stt/sample-transcript.json";
import { ffmpegBin } from "@/lib/clip-checks/media";
import { buildGraphicsLayerProps } from "@/lib/graphics-layer";
import { renderGraphicsLayer } from "@/lib/graphics-render";
import { transcriptSchema } from "@/lib/stt";

const OUT = path.resolve(process.cwd(), "..", "logs", "remotion-sample");

it("renders the transparent captions layer and a preview over the fixture video", async () => {
  mkdirSync(OUT, { recursive: true });
  const props = buildGraphicsLayerProps({
    displayText: script.display_text,
    transcript: transcriptSchema.parse(fixture),
    durationS: 6,
    highlightColour: "#93B5C6",
  });
  const layer = path.join(OUT, "captions-layer.webm");
  const result = await renderGraphicsLayer(props, layer);
  console.log(`[remotion] ${result.frames} frames in ${result.seconds} s (bundle ${result.bundle_s} s, render ${result.render_s} s) → ${layer} (${Math.round(statSync(layer).size / 1024)} KB)`);

  // Preview: fixture video cropped to 9:16, layer on top (libvpx-vp9 keeps the alpha channel).
  const preview = path.join(OUT, "preview.mp4");
  execFileSync(ffmpegBin(), [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-i", path.join(process.cwd(), "tests", "fixtures", "consent-good.mp4"),
    "-c:v", "libvpx-vp9", "-i", layer,
    "-filter_complex",
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30[bg];[bg][1:v]overlay=0:${props.band_top_y}:format=auto[v]`,
    "-map", "[v]", "-map", "0:a?", "-t", "6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-c:a", "aac", preview,
  ]);
  console.log(`[remotion] preview → ${preview}`);
  expect(statSync(preview).size).toBeGreaterThan(10_000);
}, 10 * 60_000);
