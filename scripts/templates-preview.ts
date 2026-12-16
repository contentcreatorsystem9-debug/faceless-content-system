import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";
import { bundleRemotion } from "@/lib/remotion-bundle";
import { EDIT } from "@/lib/qa/config";
import { buildSfxArgs, type SfxCue } from "@/lib/sfx";
import { isStudioTemplate, planTemplateScenes, TEMPLATE_IDS, VIDEO_TEMPLATES, type TemplateId, type TemplatePart } from "@/lib/templates";
import type { TemplateReelProps, TemplateWord } from "@/remotion/templates/TemplateReel";

// `npm run templates:preview` (by hand, on the laptop; spends nothing): the 9 templates as 15 s
// reels with Sir's real voice and face (D:/logs/demo-reel/raw.mp4, first 15 s) and real stock
// b-roll (npm run templates:media first). Output: ../logs/templates/<n>-<template>.mp4 plus a
// contact sheet per template. TEMPLATES="bold_pop,notebook" renders only those;
// TEMPLATE_SCALE=0.5 renders at half size (quicker look).

const ROOT = process.cwd();
const OUT = process.env.TEMPLATE_OUT_DIR || path.resolve(ROOT, "..", "logs", "templates");
const MEDIA = process.env.TEMPLATE_MEDIA_DIR || path.join(OUT, "media");
const RAW = process.env.TEMPLATE_FACE || path.resolve(ROOT, "..", "logs", "demo-reel", "raw.mp4");
const DURATION_S = 15;
/** The closing brand card after the words (EDIT.end_card_s; the speaker is still on the first frame, before he speaks). */
const CARD_S = EDIT.end_card_s;
const TOTAL_S = DURATION_S + CARD_S;

/** Sir's opening, in Roman Urdu, timed from the speech-to-text of raw.mp4. */
const WORDS: TemplateWord[] = (
  [
    ["Airbnb", 0.9, 1.36], ["bhi", 1.36, 1.52], ["shuru", 1.52, 1.76], ["kiya", 1.76, 2.08],
    ["do", 2.08, 2.32], ["doston", 2.32, 2.76], ["ne", 2.76, 2.9], ["jo", 2.9, 3.4], ["apna", 3.4, 3.66], ["rent", 3.66, 3.98],
    ["tak", 3.98, 4.12], ["nahi", 4.12, 4.3], ["de", 4.3, 4.52], ["pa", 4.52, 4.7], ["rahe", 4.7, 4.92], ["the,", 4.92, 5.08],
    ["unhon", 5.1, 5.76], ["ne", 5.76, 5.86], ["apne", 5.86, 6.12], ["flat", 6.12, 6.42], ["mein", 6.42, 6.58],
    ["air", 6.58, 6.98], ["mattress", 6.98, 7.36], ["bichha", 7.36, 7.68], ["diye.", 7.68, 7.94],
    ["Aap", 8.28, 8.64], ["ko", 8.64, 8.8], ["business", 8.8, 9.2], ["sikhaye", 9.2, 9.6], ["ga", 9.6, 9.7],
    ["aap", 9.7, 9.88], ["ka", 9.88, 10.0], ["bhai", 10.0, 10.26], ["Zain,", 10.26, 10.6],
    ["follow", 10.6, 11.18], ["kar", 11.18, 11.34], ["lo", 11.34, 11.48], ["ek", 11.48, 11.66], ["baar.", 11.66, 11.84],
    ["2007,", 12.32, 13.32], ["San", 13.32, 13.86], ["Francisco,", 13.86, 14.48], ["Brian…", 14.86, 15.0],
  ] as const
).map(([text, start_s, end_s]) => ({ text, start_s, end_s }));

const PARTS: TemplatePart[] = [
  { role: "hook", start_s: 0, end_s: 2.08, giant: { text: "AIRBNB", at_s: 0.9 } },
  { role: "point", start_s: 2.08, end_s: 5.1, broll: { wide: "friends", tall: "friends", extra: "bills" }, icon: "users", keyword: { text: "RENT", at_s: 3.66 } },
  { role: "point", start_s: 5.1, end_s: 8.1, broll: { wide: "mattress_c", tall: "mattress_c", extra: "apartment" }, icon: "bed", keyword: { text: "AIR MATTRESS", at_s: 6.58 } },
  { role: "cta", start_s: 8.1, end_s: 12.1, icon: "briefcase", keyword: { text: "BUSINESS", at_s: 8.8 } },
  { role: "point", start_s: 12.1, end_s: DURATION_S, broll: { wide: "sf", tall: "sf_tall", extra: "sf_tall" }, icon: "pin", giant: { text: "2007", at_s: 12.32 }, keyword: { text: "SAN FRANCISCO", at_s: 13.32 } },
];

const FOLLOW_AT_S = 10.6;

/** Sound effects per template: calm ones have fewer. */
function cuesFor(id: TemplateId, props: TemplateReelProps): SfxCue[] {
  const cues: SfxCue[] = [];
  const whoosh = id !== "clean_minimal" && id !== "notebook";
  const pop = id !== "luxury_gold";
  for (const [i, scene] of props.scenes.entries()) {
    if (i > 0 && whoosh) cues.push({ at_s: scene.start_s, kind: "whoosh" });
    if (scene.icon && pop) cues.push({ at_s: scene.start_s + 0.2, kind: "pop" });
    if (scene.keyword && pop) cues.push({ at_s: scene.keyword.at_s, kind: "pop" });
    if (scene.giant) cues.push({ at_s: scene.giant.at_s, kind: whoosh ? "whoosh" : "pop" });
  }
  cues.push({ at_s: FOLLOW_AT_S, kind: "click" });
  // Two sounds closer than 0.35 s blur: keep the first.
  return cues.sort((a, b) => a.at_s - b.at_s).filter((c, i, all) => i === 0 || c.at_s - all[i - 1]!.at_s >= 0.35);
}

const ffmpeg = (args: string[]) => execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args]);

test("9 template previews", async () => {
  const work = await import("node:fs/promises").then((fs) => fs.mkdtemp(path.join(os.tmpdir(), "templates-")));
  const publicDir = path.join(work, "public");
  await mkdir(path.join(publicDir, "fonts"), { recursive: true });
  await mkdir(path.join(publicDir, "media"), { recursive: true });
  await mkdir(OUT, { recursive: true });
  for (const file of (await readdir(path.join(ROOT, "assets", "fonts"))).filter((f) => f.endsWith(".ttf")))
    await copyFile(path.join(ROOT, "assets", "fonts", file), path.join(publicDir, "fonts", file));

  // The face: the first 16 s of Sir's clip, silent (the voice is added at the end).
  ffmpeg(["-i", RAW, "-t", "16", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", path.join(publicDir, "media", "face.mp4")]);
  const media: TemplateReelProps["media"] = {};
  for (const file of (await readdir(MEDIA)).filter((f) => f.endsWith(".mp4"))) {
    await copyFile(path.join(MEDIA, file), path.join(publicDir, "media", file));
    media[file.replace(/\.mp4$/, "")] = { src: `media/${file}`, duration_s: 7.9 };
  }

  const wanted = (process.env.TEMPLATES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // Studio Pop has its own preview (npm run studio:preview).
  const ids = TEMPLATE_IDS.filter((id) => !isStudioTemplate(id) && (wanted.length === 0 || wanted.includes(id)));
  const scale = Number(process.env.TEMPLATE_SCALE ?? "1");

  const { renderMedia, selectComposition } = await import("@remotion/renderer");
  const serveUrl = await bundleRemotion({ entryPoint: path.join(ROOT, "remotion", "index.ts"), publicDir, root: ROOT });
  try {
    for (const id of ids) {
      const n = TEMPLATE_IDS.indexOf(id) + 1;
      const tpl = VIDEO_TEMPLATES[id];
      const props: TemplateReelProps = {
        template: id,
        duration_s: TOTAL_S,
        end_card: { start_s: DURATION_S, still_s: 0 },
        face: { src: "media/face.mp4", duration_s: 16 },
        media,
        words: WORDS,
        scenes: planTemplateScenes(tpl, PARTS),
        name: "Zain",
        role: "Business coach",
        handle: "@zain.business",
        follow_at_s: FOLLOW_AT_S,
        ticker: "Airbnb ki kahani: 2 dost, rent ke paise nahi, flat mein air mattress",
      };
      const started = Date.now();
      const silent = path.join(work, `${id}.mp4`);
      const composition = await selectComposition({ serveUrl, id: "TemplateReel", inputProps: props });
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
        concurrency: Math.max(1, os.cpus().length),
        timeoutInMilliseconds: 120_000,
      });

      // Voice (first 15 s, faded at the end) + sound effects.
      const sfx = path.join(work, `${id}-sfx.wav`);
      execFileSync("ffmpeg", buildSfxArgs({ cues: cuesFor(id, props), durationS: TOTAL_S, output: sfx }));
      const out = path.join(OUT, `${String(n).padStart(2, "0")}-${id}.mp4`);
      ffmpeg([
        "-i", silent, "-i", RAW, "-i", sfx,
        "-filter_complex", `[1:a]atrim=0:${DURATION_S},asetpts=N/SR/TB,afade=t=out:st=${DURATION_S - 0.45}:d=0.45,apad=pad_dur=${CARD_S},aformat=sample_rates=48000:channel_layouts=stereo[v];[2:a]volume=0.8[s];[v][s]amix=inputs=2:duration=first:normalize=0[a]`,
        "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", String(TOTAL_S), out,
      ]);
      // Contact sheet: one picture per scene.
      const times = [...props.scenes.map((s) => Math.min(DURATION_S - 0.2, s.start_s + (s.end_s - s.start_s) * 0.7)), TOTAL_S - 0.2];
      const sheet = path.join(OUT, `${String(n).padStart(2, "0")}-${id}-sheet.jpg`);
      ffmpeg([
        ...times.flatMap((t) => ["-ss", t.toFixed(2), "-i", out]),
        "-filter_complex", `${times.map((_, i) => `[${i}:v]scale=360:640,setsar=1[f${i}]`).join(";")};${times.map((_, i) => `[f${i}]`).join("")}hstack=${times.length}`,
        "-frames:v", "1", "-q:v", "3", sheet,
      ]);
      console.log(`[templates] ${n} ${id}: ${Math.round((Date.now() - started) / 1000)} s → ${out}`);
    }
  } finally {
    await rm(serveUrl, { recursive: true, force: true }).catch(() => undefined);
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
  await writeFile(path.join(OUT, "README.txt"), "9 template previews (15 s + the 2 s end card). Voice and face: Sir's demo clip. B-roll: Pexels / Pixabay (credits in media/credits.json).\n");
}, 60 * 60_000);
