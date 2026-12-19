import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";
import { EDIT } from "@/lib/qa/config";
import { bundleRemotion } from "@/lib/remotion-bundle";
import { buildSfxArgs, sfxCues } from "@/lib/sfx";
import { applyStudioRules, type StudioPartInput } from "@/lib/studio-director";
import { layoutStudio, wordsIn } from "@/lib/studio-layout";
import { FACE_REF } from "@/lib/templates";
import type { StudioBackground } from "@/lib/studio-background";
import type { StudioReelProps } from "@/remotion/studio/StudioReel";

// `npm run studio:preview` (by hand, on the laptop; spends nothing: no Claude, no HeyGen). Runs the
// REAL Studio Pop pieces on Sir's 25 s demo: the director's rules (lib/studio-director.ts) on a
// sample Claude answer written by hand, the layout (lib/studio-layout.ts) and the StudioReel
// composition, then the voice and the sound effects the edit would add. Two videos: with the
// speaker cut out (STUDIO_PERSON, a transparent video of the same clip) and without (the fallback).
// Output: ../logs/studio-pop/. STUDIO_SCALE=0.5 renders at half size (quicker look); STUDIO_COLOUR=#2563EB
// tries a brand colour. STUDIO_BACKGROUNDS=1 (with STUDIO_PERSON): no videos, instead still pictures
// of every background (lib/studio-background.ts) at a few moments and on the end card → ../logs/studio-pop/backgrounds/
// (without STUDIO_PERSON the speaker's own video fills the frame; the end card still shows the background).

const ROOT = process.cwd();
const OUT = process.env.STUDIO_OUT_DIR || path.resolve(ROOT, "..", "logs", "studio-pop");
const MEDIA = process.env.TEMPLATE_MEDIA_DIR || path.resolve(ROOT, "..", "logs", "templates", "media");
const FACE = process.env.STUDIO_FACE || "";
const PERSON = process.env.STUDIO_PERSON || "";
const VOICE_S = 24.8;
const CARD_S = EDIT.end_card_s;
const TOTAL_S = VOICE_S + CARD_S;

/** Sir's demo words with their times (speech-to-text of the clip, the same as the 15 Dec sample). */
const WORDS = (
  [
    ["Airbnb", 0.9, 1.36], ["bhi", 1.36, 1.52], ["shuru", 1.52, 1.76], ["kiya", 1.76, 2.08],
    ["do", 2.08, 2.32], ["doston", 2.32, 2.76], ["ne", 2.76, 2.9], ["jo", 2.9, 3.4], ["apna", 3.4, 3.66], ["rent", 3.66, 3.98],
    ["tak", 3.98, 4.12], ["nahi", 4.12, 4.3], ["de", 4.3, 4.52], ["pa", 4.52, 4.7], ["rahe", 4.7, 4.92], ["the,", 4.92, 5.08],
    ["unhon", 5.1, 5.76], ["ne", 5.76, 5.86], ["apne", 5.86, 6.12], ["flat", 6.12, 6.42], ["mein", 6.42, 6.58],
    ["air", 6.58, 6.98], ["mattress", 6.98, 7.36], ["bichha", 7.36, 7.68], ["diye.", 7.68, 7.94],
    ["Aap", 8.28, 8.64], ["ko", 8.64, 8.8], ["business", 8.8, 9.2], ["sikhaye", 9.2, 9.6], ["ga", 9.6, 9.7],
    ["aap", 9.7, 9.88], ["ka", 9.88, 10.0], ["bhai", 10.0, 10.26], ["Zain,", 10.26, 10.6],
    ["follow", 10.6, 11.18], ["kar", 11.18, 11.34], ["lo", 11.34, 11.48], ["ek", 11.48, 11.66], ["baar.", 11.66, 11.84],
    ["2007,", 12.32, 13.32], ["San", 13.32, 13.86], ["Francisco,", 13.86, 14.48],
    ["Brian", 14.86, 15.22], ["Chesky", 15.22, 15.72], ["aur", 15.72, 15.96], ["Joe", 15.96, 16.26], ["Gebbia.", 16.26, 16.8],
    ["Dono", 17.1, 17.38], ["designers", 17.38, 17.9], ["the,", 17.9, 17.98], ["aur", 17.98, 18.38], ["dono", 18.38, 18.76], ["ke", 18.76, 18.9],
    ["paas", 18.9, 19.08], ["rent", 19.08, 19.3], ["ke", 19.3, 19.45], ["paise", 19.45, 19.7], ["nahi", 19.7, 19.95], ["the.", 19.95, 20.3],
    ["Isi", 20.62, 20.9], ["hafte", 20.9, 21.22], ["shehar", 21.22, 21.58], ["mein", 21.58, 21.72], ["ek", 21.72, 21.8], ["bada", 21.8, 22.18],
    ["design", 22.18, 22.52], ["conference", 22.52, 22.8], ["tha,", 22.8, 22.95],
    ["saare", 22.95, 23.3], ["hotels", 23.3, 24.3], ["full.", 24.3, 24.7],
  ] as const
).map(([text, start_s, end_s]) => ({ text, start_s, end_s }));

/** The parts the scene director would cut (lib/scene-timing.ts), with the stock clips found for each. */
const PARTS: (StudioPartInput & { start_s: number; end_s: number; media: string[] })[] = (
  [
  { n: 1, role: "hook", start_s: 0, end_s: 2.08, clips: 0, media: [] },
  { n: 2, role: "point", start_s: 2.08, end_s: 5.1, clips: 3, media: ["friends", "bills", "apartment"] },
  { n: 3, role: "point", start_s: 5.1, end_s: 8.15, clips: 2, media: ["mattress_c", "apartment"] },
  { n: 4, role: "point", start_s: 8.15, end_s: 10.6, clips: 0, media: [] },
  { n: 5, role: "point", start_s: 10.6, end_s: 12.2, clips: 0, media: [] },
  { n: 6, role: "point", start_s: 12.2, end_s: 14.8, clips: 3, media: ["sf", "sf_tall", "apartment"] },
  { n: 7, role: "point", start_s: 14.8, end_s: 17.02, clips: 0, media: [] },
  { n: 8, role: "point", start_s: 17.02, end_s: 20.4, clips: 4, media: ["friends", "apartment", "bills", "sf"] },
  { n: 9, role: "point", start_s: 20.4, end_s: 22.95, clips: 0, media: [] },
  { n: 10, role: "cta", start_s: 22.95, end_s: VOICE_S, clips: 0, media: [] },
  ] as Omit<StudioPartInput & { start_s: number; end_s: number; media: string[] }, "line">[]
).map((p) => ({ ...p, line: wordsIn(WORDS, p.start_s, p.end_s).map((w) => w.text).join(" ") }));

/** A sample of what Claude might answer (written by hand; the rules below check it like a real answer). */
const ANSWER = [
  { n: 1, block: "big_word" as const, big: "Airbnb", label: "bhi shuru kiya", card: "chart" as const },
  { n: 2, block: "reels" as const, big: "rent", sticker: "nahi" },
  { n: 3, block: "photos" as const, big: "mattress", label: "apne flat mein", card: "bed" as const },
  { n: 4, block: "kinetic" as const, big: "business" },
  { n: 5, block: "search_bar" as const, big: "follow" },
  { n: 6, block: "phone" as const, big: "2007", label: "San Francisco" },
  { n: 7, block: "cards" as const, big: "Gebbia", label: "Brian Chesky", card: "user" as const },
  { n: 8, block: "wall" as const, big: "designers", label: "dono ke paas" },
  { n: 9, block: "big_word" as const, big: "conference", label: "ek bada design" },
  { n: 10, block: "search_bar" as const, big: "hotels", sticker: "full" },
];

const ffmpeg = (args: string[]) => execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args]);

test("Studio Pop preview", async () => {
  if (!FACE) throw new Error("Set STUDIO_FACE to Sir's demo clip (and STUDIO_PERSON to its cut-out).");
  const work = await mkdtemp(path.join(os.tmpdir(), "studio-"));
  const publicDir = path.join(work, "public");
  await mkdir(path.join(publicDir, "fonts"), { recursive: true });
  await mkdir(path.join(publicDir, "media"), { recursive: true });
  await mkdir(OUT, { recursive: true });
  for (const file of (await readdir(path.join(ROOT, "assets", "fonts"))).filter((f) => f.endsWith(".ttf")))
    await copyFile(path.join(ROOT, "assets", "fonts", file), path.join(publicDir, "fonts", file));
  await copyFile(FACE, path.join(publicDir, "media", "face.mp4"));
  if (PERSON) await copyFile(PERSON, path.join(publicDir, "media", "person.webm"));
  const media: StudioReelProps["media"] = {};
  for (const file of (await readdir(MEDIA)).filter((f) => f.endsWith(".mp4"))) {
    await copyFile(path.join(MEDIA, file), path.join(publicDir, "media", file));
    media[file.replace(/\.mp4$/, "")] = { src: `media/${file}`, duration_s: 7.9 };
  }

  const direction = applyStudioRules(PARTS, ANSWER);
  console.info(`[studio] blocks: ${direction.parts.map((p) => p.block).join(", ")}`);
  const scale = Number(process.env.STUDIO_SCALE ?? "1");
  const { renderMedia, renderStill, selectComposition } = await import("@remotion/renderer");
  if (process.env.STUDIO_BACKGROUNDS) {
    // A photo for the "Your photo" background: one frame of a stock clip.
    ffmpeg(["-ss", "2", "-i", path.join(MEDIA, "apartment.mp4"), "-frames:v", "1", "-q:v", "3", path.join(publicDir, "media", "background.jpg")]);
    media.background = { src: "media/background.jpg", duration_s: 1, still: true };
  }
  const serveUrl = await bundleRemotion({ entryPoint: path.join(ROOT, "remotion", "index.ts"), publicDir, root: ROOT });
  if (process.env.STUDIO_BACKGROUNDS) {
    const dir = path.join(OUT, "backgrounds");
    await mkdir(dir, { recursive: true });
    const layout = layoutStudio({
      parts: PARTS.map((p, i) => ({ n: p.n, role: p.role, start_s: p.start_s, end_s: p.end_s, words: wordsIn(WORDS, p.start_s, p.end_s), choice: direction.parts[i]!, media: p.media })),
      face: FACE_REF,
      cutout: !!PERSON,
      followText: "saare hotels full",
      seed: "preview",
    });
    const tries: { name: string; background: StudioBackground }[] = [
      { name: "studio-grey", background: { kind: "studio", colour: null, pattern: "dots", photo: null } },
      { name: "studio-navy", background: { kind: "studio", colour: "#1E2A5A", pattern: "dots", photo: null } },
      { name: "solid-peach", background: { kind: "solid", colour: "#F6D7C3", pattern: "dots", photo: null } },
      { name: "gradient-brand", background: { kind: "gradient", colour: null, pattern: "dots", photo: null } },
      { name: "moving-teal", background: { kind: "moving", colour: "#0E7C7B", pattern: "dots", photo: null } },
      { name: "pattern-dots-cream", background: { kind: "pattern", colour: "#F3EEE4", pattern: "dots", photo: null } },
      { name: "pattern-grid-black", background: { kind: "pattern", colour: "#16161A", pattern: "grid", photo: null } },
      { name: "pattern-lines-brand", background: { kind: "pattern", colour: null, pattern: "lines", photo: null } },
      { name: "blur", background: { kind: "blur", colour: null, pattern: "dots", photo: null } },
      { name: "room", background: { kind: "room", colour: null, pattern: "dots", photo: null } },
      { name: "photo", background: { kind: "photo", colour: null, pattern: "dots", photo: "backgrounds/preview/photo.jpg" } },
    ];
    for (const { name, background } of tries) {
      const props: StudioReelProps = {
        duration_s: TOTAL_S, person: PERSON ? { src: "media/person.webm" } : null, face: { src: "media/face.mp4", duration_s: VOICE_S }, media, ...layout, words: WORDS,
        ...(process.env.STUDIO_COLOUR ? { colour: process.env.STUDIO_COLOUR } : {}), name: "Zain", role: "Business coach", end_card: { start_s: VOICE_S, still_s: 0 }, background,
      };
      const composition = await selectComposition({ serveUrl, id: "StudioReel", inputProps: props });
      // The last moment is the end card, which takes the same background.
      for (const at of [1.2, 9.4, 15.6, VOICE_S + 1.7]) {
        await renderStill({ serveUrl, composition, inputProps: props, frame: Math.round(at * 30), output: path.join(dir, `${name}-${at}s.jpg`), imageFormat: "jpeg", jpegQuality: 80, scale: 0.4, overwrite: true, chromiumOptions: process.platform === "win32" ? { gl: "angle" as const } : {} });
      }
      console.info(`[studio] background ${name} done`);
    }
    await rm(work, { recursive: true, force: true });
    return;
  }
  try {
    for (const cutout of PERSON ? [true, false] : [false]) {
      const layout = layoutStudio({
        parts: PARTS.map((p, i) => ({ n: p.n, role: p.role, start_s: p.start_s, end_s: p.end_s, words: wordsIn(WORDS, p.start_s, p.end_s), choice: direction.parts[i]!, media: p.media })),
        face: FACE_REF,
        cutout,
        followText: "saare hotels full",
        seed: "preview",
      });
      const props: StudioReelProps = {
        duration_s: TOTAL_S,
        person: cutout ? { src: "media/person.webm" } : null,
        face: { src: "media/face.mp4", duration_s: VOICE_S },
        media,
        ...layout,
        words: WORDS,
        ...(process.env.STUDIO_COLOUR ? { colour: process.env.STUDIO_COLOUR } : {}),
        name: "Zain",
        role: "Business coach",
        end_card: { start_s: VOICE_S, still_s: 0 },
      };
      const name = `${cutout ? "studio-pop-cutout" : "studio-pop-no-cutout"}${process.env.STUDIO_COLOUR ? `-${process.env.STUDIO_COLOUR.replace("#", "")}` : ""}`;
      const started = Date.now();
      const silent = path.join(work, `${name}.mp4`);
      const composition = await selectComposition({ serveUrl, id: "StudioReel", inputProps: props });
      await renderMedia({
        serveUrl,
        composition,
        inputProps: props,
        outputLocation: silent,
        codec: "h264",
        x264Preset: "veryfast",
        crf: 18,
        chromiumOptions: process.platform === "win32" ? { gl: "angle" as const } : {},
        muted: true,
        overwrite: true,
        scale,
        concurrency: Math.max(1, os.cpus().length - 1),
        timeoutInMilliseconds: 180_000,
      });
      // The sounds the edit would add (lib/sfx.ts, energetic kit) + the voice.
      const PICTURE = new Set(["reels", "wall", "phone", "photos"]);
      const scenes = PARTS.map((p, i) => ({ type: PICTURE.has(direction.parts[i]!.block) ? ("split" as const) : ("face_card" as const), start_s: p.start_s }));
      const clicks = layout.beats.flatMap((b) => b.els.flatMap((el) => (el.kind === "pointer" ? el.clicks : el.kind === "drag" ? [el.pressAt, el.releaseAt] : el.kind === "follow" ? [el.clickAt] : [])));
      const sfx = path.join(work, `${name}-sfx.wav`);
      execFileSync("ffmpeg", buildSfxArgs({ cues: sfxCues(scenes, "energetic", clicks), durationS: TOTAL_S, output: sfx }));
      const out = path.join(OUT, `${name}.mp4`);
      ffmpeg([
        "-i", silent, "-i", FACE, "-i", sfx,
        "-filter_complex", `[1:a]atrim=0:${VOICE_S},asetpts=N/SR/TB,afade=t=out:st=${VOICE_S - 0.4}:d=0.4,apad=pad_dur=${CARD_S},aformat=sample_rates=48000:channel_layouts=stereo[v];[2:a]volume=0.8[s];[v][s]amix=inputs=2:duration=first:normalize=0[a]`,
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", String(TOTAL_S), out,
      ]);
      // One picture per part (late in the part, when its blocks are in) + the end card.
      const times = [...PARTS.map((p) => p.start_s + (p.end_s - p.start_s) * 0.75), TOTAL_S - 0.3];
      const shots = times.map((t, i) => {
        const file = path.join(work, `${name}-${i}.png`);
        ffmpeg(["-ss", t.toFixed(2), "-i", out, "-frames:v", "1", "-vf", "scale=270:480", file]);
        return file;
      });
      ffmpeg([...shots.flatMap((f) => ["-i", f]), "-filter_complex", `${shots.map((_, i) => `[${i}:v]`).join("")}hstack=${shots.length}`, path.join(OUT, `${name}-frames.jpg`)]);
      console.info(`[studio] ${out} in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await rm(serveUrl, { recursive: true, force: true }).catch(() => undefined);
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
});
