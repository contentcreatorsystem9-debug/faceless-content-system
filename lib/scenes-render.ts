import "server-only";
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readEnv } from "@/lib/config";
import type { StyleTemplateProps } from "@/remotion/StyleTemplate";
import type { TemplateReelProps } from "@/remotion/templates/TemplateReel";
import type { StudioReelProps } from "@/remotion/studio/StudioReel";
import { bundleRemotion } from "@/lib/remotion-bundle";

// Renders the whole PICTURE of a scenes video (remotion/StyleTemplate.tsx): the twin, b-roll,
// split screens, circles, cards, panels, captions and the end card, as a silent H.264 MP4.
// FFmpeg then adds the voice, music, loudness, AI label and trial marks (lib/edit.ts
// extras.scenes_video). Used by the editor (lib/edit-flow.ts) and the previews
// (npm run style:templates).
//
// Remotion's OffthreadVideo reads media from the bundle's public folder only, so each render
// gets its own folder: <workDir>/public/{fonts,media}. Licence and browser: as lib/graphics-render.ts.

const ROOT = process.cwd();
export const SCENES_COMPOSITION_ID = "StyleTemplate";

export type ScenesMedia = {
  /** The raw HeyGen render (or, in previews, a stand-in clip); null = a drawn stand-in. */
  face: { file: string; duration_s: number } | null;
  /** Scene b-roll label (the search words) → the downloaded clip and its length. */
  broll: Record<string, { file: string; duration_s: number; width?: number; height?: number }>;
  /** Scene b-roll label → a photo, for parts with no video. */
  photos?: Record<string, { file: string; width?: number; height?: number }>;
};

export type RenderScenesResult = {
  file: string;
  frames: number;
  seconds: number;
  bundle_s: number;
  render_s: number;
};

/**
 * props.face / props.broll are filled here from `media` (callers pass them empty).
 * scale: 1 for real edits (1080x1920), 0.5 for quick previews.
 */
export async function renderScenesVideo(input: {
  props: StyleTemplateProps;
  media: ScenesMedia;
  fontsDir: string;
  workDir: string;
  outFile: string;
  scale?: number;
  timeoutMs?: number;
  concurrency?: number | null;
  /** 0 to 1 while the frames are drawn. */
  onProgress?: (fraction: number) => void;
}): Promise<RenderScenesResult> {
  const started = Date.now();
  const publicDir = path.join(input.workDir, "scenes-public");
  await mkdir(path.join(publicDir, "fonts"), { recursive: true });
  await mkdir(path.join(publicDir, "media"), { recursive: true });
  for (const file of (await readdir(input.fontsDir)).filter((f) =>
    f.endsWith(".ttf"),
  )) {
    await copyFile(
      path.join(input.fontsDir, file),
      path.join(publicDir, "fonts", file),
    );
  }
  const publish = async (file: string, name: string) => {
    const target = `${name}${path.extname(file).toLowerCase() || ".mp4"}`;
    await copyFile(file, path.join(publicDir, "media", target));
    return `media/${target}`;
  };
  const face = input.media.face
    ? {
        src: await publish(input.media.face.file, "face"),
        duration_s: input.media.face.duration_s,
      }
    : null;
  const broll: StyleTemplateProps["broll"] = {};
  let i = 0;
  for (const [label, clip] of Object.entries(input.media.broll))
    broll[label] = { src: await publish(clip.file, `broll-${i++}`), duration_s: clip.duration_s, width: clip.width, height: clip.height };
  const photos: NonNullable<StyleTemplateProps["photos"]> = {};
  let n = 0;
  for (const [label, photo] of Object.entries(input.media.photos ?? {})) {
    photos[label] = { src: await publish(photo.file, `photo-${n++}`), width: photo.width, height: photo.height };
  }
  const props: StyleTemplateProps = { ...input.props, face, broll, photos };
  return renderComposition({ id: SCENES_COMPOSITION_ID, props, publicDir, input, started });
}

/**
 * A video drawn on the client's template (remotion/templates/TemplateReel.tsx): the speaker and
 * each chosen clip or photo are copied into the render's public folder first. Silent, like the
 * scenes video: FFmpeg adds the voice, music, loudness and marks.
 */
export async function renderTemplateVideo(input: {
  props: TemplateReelProps;
  face: { file: string; duration_s: number };
  media: Record<string, { file: string; duration_s: number; still?: boolean }>;
  fontsDir: string;
  workDir: string;
  outFile: string;
  timeoutMs?: number;
  onProgress?: (fraction: number) => void;
}): Promise<RenderScenesResult> {
  const started = Date.now();
  const publicDir = path.join(input.workDir, "template-public");
  await mkdir(path.join(publicDir, "fonts"), { recursive: true });
  await mkdir(path.join(publicDir, "media"), { recursive: true });
  for (const file of (await readdir(input.fontsDir)).filter((f) => f.endsWith(".ttf"))) {
    await copyFile(path.join(input.fontsDir, file), path.join(publicDir, "fonts", file));
  }
  const publish = async (file: string, name: string) => {
    const target = `${name}${path.extname(file).toLowerCase() || ".mp4"}`;
    await copyFile(file, path.join(publicDir, "media", target));
    return `media/${target}`;
  };
  const media: TemplateReelProps["media"] = {};
  let i = 0;
  for (const [label, clip] of Object.entries(input.media)) {
    media[label] = { src: await publish(clip.file, `clip-${i++}`), duration_s: clip.duration_s, ...(clip.still ? { still: true } : {}) };
  }
  const props: TemplateReelProps = { ...input.props, face: { src: await publish(input.face.file, "face"), duration_s: input.face.duration_s }, media };
  return renderComposition({ id: TEMPLATE_COMPOSITION_ID, props, publicDir, input, started });
}

export const TEMPLATE_COMPOSITION_ID = "TemplateReel";

/**
 * A Studio Pop video (remotion/studio/StudioReel.tsx): the speaker's video, the cut-out speaker
 * (a transparent video, when there is one) and every clip or photo are copied into the render's
 * public folder first. Silent, like the template video.
 */
export async function renderStudioVideo(input: {
  props: StudioReelProps;
  face: { file: string; duration_s: number };
  person: { file: string } | null;
  media: Record<string, { file: string; duration_s: number; still?: boolean }>;
  fontsDir: string;
  workDir: string;
  outFile: string;
  timeoutMs?: number;
  onProgress?: (fraction: number) => void;
}): Promise<RenderScenesResult> {
  const started = Date.now();
  const publicDir = path.join(input.workDir, "studio-public");
  await mkdir(path.join(publicDir, "fonts"), { recursive: true });
  await mkdir(path.join(publicDir, "media"), { recursive: true });
  for (const file of (await readdir(input.fontsDir)).filter((f) => f.endsWith(".ttf"))) {
    await copyFile(path.join(input.fontsDir, file), path.join(publicDir, "fonts", file));
  }
  const publish = async (file: string, name: string) => {
    const target = `${name}${path.extname(file).toLowerCase() || ".mp4"}`;
    await copyFile(file, path.join(publicDir, "media", target));
    return `media/${target}`;
  };
  const media: StudioReelProps["media"] = {};
  let i = 0;
  for (const [label, clip] of Object.entries(input.media)) {
    media[label] = { src: await publish(clip.file, `clip-${i++}`), duration_s: clip.duration_s, ...(clip.still ? { still: true } : {}) };
  }
  const props: StudioReelProps = {
    ...input.props,
    face: { src: await publish(input.face.file, "face"), duration_s: input.face.duration_s },
    person: input.person ? { src: await publish(input.person.file, "person") } : null,
    media,
  };
  return renderComposition({ id: STUDIO_COMPOSITION_ID, props, publicDir, input, started });
}

export const STUDIO_COMPOSITION_ID = "StudioReel";

/** Bundles, renders `id` with `props` to input.outFile (silent H.264), and always removes the bundle. */
async function renderComposition(args: {
  id: string;
  props: StyleTemplateProps | TemplateReelProps | StudioReelProps;
  publicDir: string;
  started: number;
  input: { outFile: string; scale?: number; timeoutMs?: number; concurrency?: number | null; onProgress?: (fraction: number) => void };
}): Promise<RenderScenesResult> {
  const { input, props, publicDir, started } = args;
  const { renderMedia, selectComposition } = await import("@remotion/renderer");
  // In its own process: the bundler cannot load under the worker's "react-server" condition.
  const serveUrl = await bundleRemotion({ entryPoint: path.join(ROOT, "remotion", "index.ts"), publicDir, root: ROOT });
  const bundled = Date.now();
  const browserExecutable =
    readEnv("REMOTION_BROWSER_EXECUTABLE") ??
    readEnv("PUPPETEER_EXECUTABLE_PATH") ??
    null;
  let frames = 0;
  try {
    const composition = await selectComposition({
      serveUrl,
      id: args.id,
      inputProps: props,
      browserExecutable,
    });
    frames = composition.durationInFrames;
    await renderMedia({
      serveUrl,
      composition,
      inputProps: props,
      outputLocation: input.outFile,
      codec: "h264",
      // This picture is encoded once more by FFmpeg, so encode it fast at high quality here.
      x264Preset: "veryfast",
      crf: 16,
      // Drawing on the graphics chip was about a third faster on the Windows laptop (same picture).
      // Linux servers have no graphics chip, so Remotion's default stays there.
      chromiumOptions: process.platform === "win32" ? { gl: "angle" as const } : {},
      muted: true,
      onProgress: ({ progress }) => input.onProgress?.(progress),
      overwrite: true,
      scale: input.scale ?? 1,
      concurrency: input.concurrency ?? Math.max(1, os.cpus().length),
      timeoutInMilliseconds: input.timeoutMs ?? 120_000,
      browserExecutable,
      licenseKey: readEnv("REMOTION_LICENSE_KEY") ?? null,
    });
  } finally {
    // Each bundle is a ~40 MB folder in the temp folder (it holds a copy of the media): never leave it.
    await rm(serveUrl, { recursive: true, force: true }).catch(() => undefined);
  }
  const s = (ms: number) => Math.round(ms / 100) / 10;
  return {
    file: input.outFile,
    frames,
    seconds: s(Date.now() - started),
    bundle_s: s(bundled - started),
    render_s: s(Date.now() - bundled),
  };
}
