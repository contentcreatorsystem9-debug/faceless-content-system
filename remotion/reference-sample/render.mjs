// SAMPLE ONLY (15 Dec 2026). Renders the reference-style sample on this laptop; spends nothing
// (no Claude, no HeyGen). Run from the repo root:
//   node remotion/reference-sample/render.mjs <work dir with clip.mp4 + person.webm> <out dir>
// The beat list below is written by hand; in the real feature the Claude scene director writes it.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const ROOT = process.cwd();
const [WORK, OUT] = process.argv.slice(2);
if (!WORK || !OUT) throw new Error("usage: render.mjs <work dir> <out dir>");
const FULL = 24.8;
/** TEST_S=6 renders only the first 6 seconds (a quick layout check). */
const DURATION = Number(process.env.TEST_S || FULL);
/** TEST_FROM=17 starts the quick check there (picture only is meaningful). */
const FROM = Number(process.env.TEST_FROM || 0);
const MEDIA = path.resolve(ROOT, "..", "logs", "templates", "media");

const w = (text, at) => ({ text, at });
const words = (list) => list.map(([text, at]) => w(text, at));
const marks = (at, items) => ({ kind: "marks", at, items: items.map(([x, y, ch, red]) => ({ x, y, ch, red: !!red })) });

// Speaker sizes (scaled from the bottom centre). Head top ≈ 1920 - 1448 × scale.
const M = (name) => `media/${name}.mp4`;
const beats = [
  // 0–2.08 Hook (s 0.92, head top ≈ 588): pixels, AIRBNB behind the head, loop, sticker, chart card.
  { start: 0, end: 2.08, els: [
    { kind: "pixels", at: 0, x: 540, y: 760, spread: 360, count: 18, seed: "intro" },
    { kind: "glow", at: 0.1, x: 540, y: 760, r: 560 },
    { kind: "label", at: 0.4, style: "thin", text: "ye kahani hai", x: 150, y: 430, size: 64 },
    { kind: "big", at: 0.9, text: "AIRBNB", y: 600, size: 215, tone: "gloss", behind: true },
    { kind: "label", at: 1.36, style: "cursor", text: "bhi shuru kiya", x: 600, y: 440 },
    { kind: "loop", at: 1.45, x: 540, y: 590, w: 990, h: 330, ghost: true },
    { kind: "sticker", at: 1.6, text: "STORY", x: 230, y: 800, rotate: -9, style: "white" },
    { kind: "card", at: 1.15, card: "chart", x: 885, y: 840, w: 230, tilt: 6, tick: 1.25 },
    { kind: "button", at: 1.7, icon: "heart", x: 940, y: 1080 },
    marks(1.0, [[120, 380, "+", 1], [965, 330, "×"], [985, 640, "○", 1], [110, 1000, "□"], [70, 640, "×", 1]]),
  ] },
  // 2.08–5.1 Two friends, no RENT (s 0.8, head ≈ 762): pink disc, people row, RENT behind, 4 reel cards spin in around him.
  { start: 2.08, end: 5.1, els: [
    { kind: "disc", at: 2.1, x: 540, y: 820, r: 380 },
    { kind: "people", at: 2.32, x: 540, y: 400, pill: "2 dost" },
    { kind: "kinetic", at: 2.08, until: 2.95, y: 560, size: 52, words: words([["do", 2.08], ["doston", 2.32], ["ne", 2.76]]) },
    { kind: "label", at: 2.95, until: 3.66, style: "cursor", text: "jo apna", x: 140, y: 560 },
    { kind: "big", at: 3.66, text: "RENT", y: 740, size: 250, tone: "ink", behind: true },
    { kind: "loop", at: 3.9, x: 540, y: 735, w: 740, h: 290, ghost: true, tilt: 3 },
    { kind: "reels", at: 2.3, w: 250, h: 390, items: [
      { src: M("friends"), x: 185, y: 960, tilt: -7, at: 2.3, dir: 1, caption: "2 *dost" },
      { src: M("bills"), x: 895, y: 940, tilt: 7, at: 2.5, dir: -1, caption: "*RENT?" },
      { src: M("apartment"), x: 170, y: 1370, tilt: 6, at: 3.7, dir: -1, caption: "flat" },
      { src: M("sf"), x: 910, y: 1350, tilt: -6, at: 3.9, dir: 1, caption: "*$0" },
    ] },
    { kind: "sticker", at: 4.15, text: "nahi?", x: 840, y: 570, rotate: 10, style: "grey", size: 70 },
    { kind: "alert", at: 4.0, typeEnd: 4.95, text: "Rent tak nahi de pa rahe the", x: 540, y: 1720, w: 900 },
    { kind: "pointer", at: 4.3, dur: 0.8, path: [[700, 1900], [880, 1740]], clicks: [4.95] },
    marks(2.1, [[90, 640, "+", 1], [990, 650, "□"], [540, 1580, "×", 1]]),
  ] },
  // 5.1–8.15 Air MATTRESS in the flat (s 0.92): pictures of the flat and a mattress turning, pointer ticks the bed.
  { start: 5.1, end: 8.15, els: [
    { kind: "label", at: 5.1, until: 6.58, style: "cursor", text: "unhon ne apne flat mein", x: 140, y: 420 },
    { kind: "label", at: 6.58, style: "pill", text: "air", x: 150, y: 450, size: 54 },
    { kind: "big", at: 6.98, text: "MATTRESS", y: 610, size: 148, tone: "gloss", behind: true },
    { kind: "loop", at: 7.36, x: 540, y: 605, w: 1010, h: 290, ghost: true },
    { kind: "photos", at: 5.9, items: [
      { src: M("apartment"), x: 170, y: 990, w: 280, h: 390, tilt: -7, at: 6.0, from: "left" },
      { src: M("mattress_c"), x: 905, y: 960, w: 290, h: 390, tilt: 7, at: 6.62, from: "right" },
    ] },
    { kind: "card", at: 7.0, card: "bed", x: 900, y: 1330, w: 170, tilt: 6, tick: 7.75 },
    { kind: "pointer", at: 7.05, dur: 0.75, path: [[1060, 1650], [920, 1350]], clicks: [7.72] },
    { kind: "button", at: 7.0, icon: "play", x: 150, y: 1260 },
    marks(5.2, [[960, 360, "+", 1], [80, 700, "○"], [1000, 1180, "□", 1]]),
  ] },
  // 8.15–9.95 Red-reel look: plain words, then retro BUSINESS with a mouse on a red cable, pixel squares.
  { start: 8.15, end: 9.95, els: [
    { kind: "kinetic", at: 8.28, y: 470, size: 50, words: words([["aap", 8.28], ["ko", 8.64], ["sikhaye", 9.2], ["ga", 9.6]]) },
    { kind: "retro", at: 8.8, text: "BUSINESS", x: 520, y: 580, size: 150, mouseAt: 9.0 },
    { kind: "pixels", at: 8.7, x: 540, y: 700, spread: 420, count: 10, seed: "biz" },
    { kind: "pointer", at: 8.3, dur: 0.6, path: [[300, 330], [420, 440]], clicks: [] },
  ] },
  // 9.95–10.6 "aap ka bhai ZAIN": thin italic + heavy italic deep red, pixel ring, swoosh, pixels.
  { start: 9.95, end: 10.6, els: [
    { kind: "label", at: 9.7, style: "thin", text: "aap ka bhai", x: 200, y: 450, size: 76 },
    { kind: "pixelRing", at: 9.98, x: 540, y: 640, r: 400, band: 70 },
    { kind: "big", at: 10.0, text: "ZAIN", y: 640, size: 280, tone: "deep", italic: true, behind: true },
    { kind: "swoosh", at: 10.2, x: 640, y: 790, w: 420 },
    { kind: "pixels", at: 9.98, x: 540, y: 600, spread: 380, count: 12, seed: "zain" },
  ] },
  // 10.6–12.2 FOLLOW + the follow bar, clicked.
  { start: 10.6, end: 12.2, els: [
    { kind: "big", at: 10.62, text: "FOLLOW", y: 430, size: 190, tone: "ink" },
    { kind: "loop", at: 10.95, x: 540, y: 430, w: 960, h: 290, ghost: true, tilt: -3 },
    { kind: "sticker", at: 11.18, text: "kar lo!", x: 820, y: 620, rotate: 7, style: "white", size: 54 },
    { kind: "follow", at: 10.7, clickAt: 11.5, y: 1650 },
    { kind: "pixelCorners", at: 11.85, dur: 0.6 },
    marks(10.7, [[110, 300, "×", 1], [970, 260, "○"], [80, 760, "+"], [1000, 860, "□", 1]]),
  ] },
  // 12.2–14.8 2007, San Francisco (s 0.6, small): phone collage on a grid above, stacked words between.
  { start: 12.2, end: 14.8, els: [
    { kind: "collage", at: 12.25, x: 540, y: 470, a: { src: M("sf"), tag: "2007" }, b: { src: M("sf_tall"), tag: "SAN FRANCISCO", feed: [M("sf_tall"), M("apartment"), M("friends")] }, nextAt: 13.4 },
    { kind: "stack", at: 12.32, top: "do hazaar saath", main: "2007", under: "San Francisco, California", x: 540, y: 905, size: 150 },
    { kind: "pointer", at: 13.0, dur: 0.75, path: [[1060, 900], [880, 650]], clicks: [13.62] },
  ] },
  // 14.8–17.02 The founders (s 0.72): two tilted 3D cards, a pointer goes from one to the other.
  { start: 14.8, end: 17.02, els: [
    { kind: "founders", at: 14.86, second: 15.96, x: 540, y: 470 },
    { kind: "kinetic", at: 14.86, y: 810, size: 46, words: words([["Brian", 14.86], ["Chesky", 15.22], ["aur", 15.72], ["Joe", 15.96], ["Gebbia", 16.26]]) },
    { kind: "pointer", at: 15.0, dur: 1.7, path: [[300, 900], [330, 520], [720, 560]], clicks: [15.55, 16.5] },
    marks(14.9, [[90, 200, "+", 1], [1000, 170, "○"], [70, 900, "×"], [1010, 940, "□", 1]]),
  ] },
  // 17.02–20.4 Both DESIGNERS (s 0.72, head ≈ 877): 4 cards hung on the wall above and around him, helix over him.
  { start: 17.02, end: 20.4, els: [
    { kind: "wall", at: 17.1, items: [
      { x: 255, y: 330, w: 250, h: 330, at: 17.1, src: M("friends"), caption: "dono *designers" },
      { x: 830, y: 300, w: 240, h: 310, at: 17.35, src: M("apartment"), swap: M("sf"), swapAt: 18.9, caption: "San Francisco" },
      { x: 240, y: 690, w: 250, h: 300, at: 17.7, text: ["DONO KE", "PAAS?"] },
      { x: 850, y: 660, w: 250, h: 300, at: 18.0, src: M("bills"), caption: "*rent ke paise" },
    ] },
    { kind: "big", at: 17.38, text: "DESIGNERS", y: 900, size: 130, tone: "gloss", behind: true },
    { kind: "helix", at: 18.2, out: 19.3, x: 560, top: 1020, bottom: 1600, amp: 100 },
    { kind: "kinetic", at: 17.98, until: 19.05, y: 1760, words: words([["aur", 17.98], ["dono", 18.38], ["ke", 18.76], ["paas", 18.9]]) },
    { kind: "alert", at: 19.08, typeEnd: 19.9, text: "Rent ke paise nahi", x: 540, y: 1760, w: 820 },
    marks(17.1, [[540, 170, "+", 1], [80, 1000, "×"], [1000, 1000, "○", 1], [540, 500, "□"]]),
  ] },
  // 20.4–22.95 A big DESIGN CONFERENCE that week (s 1.0, head ≈ 472).
  { start: 20.4, end: 22.95, els: [
    { kind: "kinetic", at: 20.62, until: 22.15, y: 300, words: words([["isi", 20.62], ["hafte", 20.9], ["shehar", 21.22], ["mein", 21.58], ["ek", 21.72], ["bada", 21.8]]) },
    { kind: "label", at: 22.18, style: "pill", text: "design", x: 150, y: 290, size: 54 },
    { kind: "big", at: 22.52, text: "CONFERENCE", y: 480, size: 120, tone: "ink", behind: true },
    { kind: "calendar", at: 20.9, x: 540, y: 1700 },
    { kind: "pointer", at: 21.2, dur: 0.9, path: [[1050, 1900], [700, 1720]], clicks: [22.0] },
    marks(20.5, [[110, 600, "+", 1], [980, 560, "□"], [960, 1000, "×", 1]]),
  ] },
  // 22.95–end Every hotel FULL (s 0.84, head ≈ 704): photo cards turning around him, stamped.
  { start: 22.95, end: 30, els: [
    { kind: "glow", at: 22.95, x: 540, y: 700, r: 520 },
    { kind: "label", at: 22.95, style: "cursor", text: "saare hotels", x: 140, y: 380 },
    { kind: "big", at: 24.3, text: "FULL", y: 560, size: 280, tone: "gloss", behind: true },
    { kind: "thumbs", at: 23.0, fullAt: 24.3, items: [
      { x: 180, y: 960, tilt: -8, at: 23.0, tone: "linear-gradient(160deg,#5b8def,#2d4fb8)" },
      { x: 900, y: 920, tilt: 7, at: 23.15, tone: "linear-gradient(160deg,#ff8fa6,#f0213f)" },
      { x: 165, y: 1320, tilt: 6, at: 23.3, tone: "linear-gradient(160deg,#3d3d46,#111114)" },
      { x: 915, y: 1290, tilt: -6, at: 23.45, tone: "linear-gradient(160deg,#9a6bff,#5a2fd1)" },
    ] },
  ] },
];

const props = {
  duration_s: FULL,
  person: { src: "person.webm" },
  beats,
  whips: [2.08, 8.15, 10.6, 12.2, 14.8, 20.4, 22.95],
  washes: [5.1, 17.02],
  shots: [
    { start: 0, scale: 0.92 }, { start: 2.08, scale: 0.8 }, { start: 5.1, scale: 0.92 }, { start: 8.15, scale: 0.86 },
    { start: 10.6, scale: 0.85 }, { start: 12.2, scale: 0.6 }, { start: 14.8, scale: 0.72 }, { start: 17.02, scale: 0.72 },
    { start: 20.4, scale: 1.0 }, { start: 22.95, scale: 0.84 },
  ],
  zooms: [
    { start: 0, end: 2.08, from: 1.0, to: 1.04 },
    { start: 6.98, end: 8.15, from: 1.0, to: 1.06, ease: "snap" },
    { start: 9.98, end: 10.6, from: 1.0, to: 1.06, ease: "snap" },
    { start: 22.52, end: 22.95, from: 1.0, to: 1.08, ease: "snap" },
  ],
};

// Sound: whoosh on each whip, pop on each card/icon/word, a click on Follow (same sounds as lib/sfx.ts).
const SOURCES = {
  click: "sine=frequency=1600:sample_rate=48000:duration=0.05,afade=t=in:d=0.002,afade=t=out:st=0.005:d=0.045,volume=-1dB",
  pop: "sine=frequency=520:sample_rate=48000:duration=0.14,afade=t=in:d=0.008,afade=t=out:st=0.02:d=0.12,volume=-3dB",
  whoosh: "anoisesrc=color=pink:sample_rate=48000:duration=0.4:seed=7,highpass=f=500,lowpass=f=3500,afade=t=in:d=0.24,afade=t=out:st=0.24:d=0.16,volume=-4dB",
};
const cues = [
  ...[...props.whips, ...props.washes].map((at) => ({ at: at - 0.2, kind: "whoosh" })),
  { at: 11.5, kind: "click" },
  { at: 13.4, kind: "pop" },
];
for (const b of beats)
  for (const el of b.els) {
    if (["card", "big", "sticker", "people", "pin", "alert", "calendar", "button", "stack", "retro"].includes(el.kind)) cues.push({ at: el.at, kind: "pop" });
    if (el.kind === "photos" || el.kind === "reels" || el.kind === "wall") for (const it of el.items) cues.push({ at: it.at, kind: "whoosh" });
    if (el.kind === "collage" || el.kind === "pixelCorners" || el.kind === "pixelRing" || el.kind === "helix") cues.push({ at: el.at, kind: "whoosh" });
    if (el.kind === "pointer") for (const c of el.clicks) cues.push({ at: c, kind: "click" });
    if (el.kind === "founders") cues.push({ at: el.at, kind: "whoosh" }, { at: el.second, kind: "whoosh" });
    if (el.kind === "pixels" || el.kind === "ring") cues.push({ at: el.at, kind: "whoosh" });
    if (el.kind === "thumbs") for (const t of [...el.items.map((i) => i.at), el.fullAt]) cues.push({ at: t, kind: "pop" });
  }
const sorted = cues.sort((a, b) => a.at - b.at).filter((c, i, all) => i === 0 || c.kind === "click" || c.at - all[i - 1].at >= 0.18);

const ff = (args) => execFileSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args]);

mkdirSync(OUT, { recursive: true });
const pub = path.join(WORK, "public");
mkdirSync(path.join(pub, "fonts"), { recursive: true });
for (const f of readdirSync(path.join(ROOT, "assets", "fonts")).filter((f) => f.endsWith(".ttf")))
  copyFileSync(path.join(ROOT, "assets", "fonts", f), path.join(pub, "fonts", f));
copyFileSync(path.join(WORK, "person.webm"), path.join(pub, "person.webm"));
// Laptop sample only: Windows Arial Black stands in for a free wide black font (production needs an OFL one).
// Free OFL fonts from assets/fonts (licences in assets/fonts/licenses), same names the design uses.
const FONTS = path.join(ROOT, "assets", "fonts");
for (const [from, to] of [["ArchivoBlack-Regular.ttf", "Wide-Black.ttf"], ["ArchivoBlack-Regular.ttf", "Heavy.ttf"], ["Barlow-BlackItalic.ttf", "Heavy-Italic.ttf"], ["Bungee-Regular.ttf", "Retro.ttf"], ["Poppins-LightItalic.ttf", "Thin-Italic.ttf"], ["Poppins-SemiBold.ttf", "Plain.ttf"]])
  copyFileSync(path.join(FONTS, from), path.join(pub, "fonts", to));
// Stock clips already on this laptop (Pexels / Pixabay, from npm run templates:media).
mkdirSync(path.join(pub, "media"), { recursive: true });
for (const f of readdirSync(MEDIA).filter((f) => f.endsWith(".mp4"))) copyFileSync(path.join(MEDIA, f), path.join(pub, "media", f));

const started = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(ROOT, "remotion", "reference-sample", "index.ts"), publicDir: pub });
const composition = await selectComposition({ serveUrl, id: "RefSample", inputProps: props });
const silent = path.join(WORK, "silent.mp4");
await renderMedia({
  serveUrl,
  composition,
  inputProps: props,
  outputLocation: silent,
  frameRange: [Math.round(FROM * 30), Math.round(DURATION * 30) - 1],
  codec: "h264",
  x264Preset: "veryfast",
  crf: 17,
  muted: true,
  overwrite: true,
  chromiumOptions: process.platform === "win32" ? { gl: "angle" } : {},
  concurrency: Math.max(1, os.cpus().length - 1),
  timeoutInMilliseconds: 180_000,
  onProgress: ({ progress }) => {
    const p = Math.round(progress * 100);
    if (p % 10 === 0) process.stdout.write(`\r[render] ${p}%   `);
  },
});
console.log(`\n[render] picture done in ${Math.round((Date.now() - started) / 1000)} s`);
rmSync(serveUrl, { recursive: true, force: true });

const sfx = path.join(WORK, "sfx.wav");
ff([
  "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${DURATION}`,
  ...sorted.flatMap((c) => ["-f", "lavfi", "-i", SOURCES[c.kind]]),
  "-filter_complex",
  [
    ...sorted.map((c, i) => `[${i + 1}:a]aformat=channel_layouts=stereo,adelay=${Math.max(0, Math.round(c.at * 1000))}:all=1[c${i}]`),
    `[0:a]${sorted.map((_, i) => `[c${i}]`).join("")}amix=inputs=${sorted.length + 1}:duration=first:normalize=0[out]`,
  ].join(";"),
  "-map", "[out]", "-c:a", "pcm_s16le", sfx,
]);
const out = path.join(OUT, "reference-style-sample.mp4");
ff([
  "-i", silent, "-i", path.join(WORK, "clip.mp4"), "-i", sfx,
  "-filter_complex", `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=out:st=${DURATION - 0.4}:d=0.4[v];[2:a]volume=0.75[s];[v][s]amix=inputs=2:duration=first:normalize=0[a]`,
  "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", String(DURATION), out,
]);
console.log(`[render] ${out}`);
