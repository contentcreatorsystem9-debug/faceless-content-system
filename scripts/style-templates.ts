// `npm run style:templates` (by hand, laptop only): renders one PREVIEW reel per style kit
// (remotion/StyleTemplate.tsx, through lib/scenes-render.ts like the real editor) into
// ../logs/style-templates/, plus contact-sheet.png. Each sample script is split into beats
// (hook, point, example, story, stat, myth, steps, compare, proof, document, place, question,
// cta); lib/style-kits.ts planScenes turns them into the scenes that kit allows.
//
// Media (optional, free stock clips the owner downloaded, e.g. Pixabay; never committed):
//   <media>/face.mp4             a person talking to camera (stands in for the HeyGen twin)
//   <media>/<niche>/*.mp4        b-roll for that niche: lawyer, doctor, coach, real_estate
// <media> = STYLE_MEDIA_DIR, else ~/Downloads/style-templates. Missing clips → plain stand-ins.
// No network: Remotion's local bundle server and a headless Chrome only.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { ffmpegBin } from "@/lib/clip-checks/media";
import { renderScenesVideo } from "@/lib/scenes-render";
import { planScenes, STYLE_KITS, type BeatRole, type StyleKitName } from "@/lib/style-kits";
import { simplePages, type StyleTemplateProps, type TemplateWord } from "@/remotion/StyleTemplate";

const ROOT = process.cwd();
const OUT = path.resolve(ROOT, "..", "logs", "style-templates");
const MEDIA = process.env.STYLE_MEDIA_DIR || path.join(os.homedir(), "Downloads", "style-templates");
// Remotion's temporary bundles and frames go next to the output, not to the system drive.
const TMP = path.join(OUT, "tmp");
mkdirSync(TMP, { recursive: true });
process.env.TEMP = TMP;
process.env.TMP = TMP;
process.env.TMPDIR = TMP;

type SampleBeat = { role: BeatRole; seconds: number; say: string; text?: string; broll?: string };
type Sample = {
  niche: string;
  kit: StyleKitName;
  tag: string;
  role_label: string;
  headline: string;
  headline_key: string;
  beats: SampleBeat[];
  name: string;
  handle: string;
  cta: string;
};

// Made-up people, places, quotes and examples, for previews only.
const SAMPLES: Sample[] = [
  {
    niche: "lawyer", kit: "professional", tag: "LEGAL TIP", role_label: "Accident lawyer",
    headline: "3 things to do after a car accident", headline_key: "accident",
    beats: [
      { role: "hook", seconds: 2.8, say: "Had a car accident? Do these three things." },
      { role: "question", seconds: 2.4, say: "Do you need a lawyer for a small crash?", text: "Do I need a lawyer for a small crash?" },
      { role: "steps", seconds: 3, say: "Call the police, take photos, get witness names.", text: "Call the police|Take photos|Get witness names" },
      { role: "document", seconds: 2.6, say: "The police report is your strongest proof.", text: "Police report|Driver B admitted fault at the scene" },
      { role: "example", seconds: 2.4, say: "Even if the crash looks small.", broll: "car accident" },
      { role: "myth", seconds: 2.6, say: "Saying sorry can hurt your claim.", text: "Saying sorry is just polite|It can be used against you" },
      { role: "proof", seconds: 2.4, say: "One client got paid in two weeks.", text: "They handled everything in two weeks|A client" },
      { role: "cta", seconds: 2.2, say: "" },
    ],
    name: "Adv. Sara Khan", handle: "@sarakhan.law", cta: "Follow for legal tips",
  },
  {
    niche: "doctor", kit: "trust", tag: "HEALTH TIP", role_label: "Family doctor",
    headline: "Headache every evening? Check your screen", headline_key: "screen",
    beats: [
      { role: "hook", seconds: 2.8, say: "Headache every evening? Your screen could be why." },
      { role: "stat", seconds: 2.4, say: "Try the twenty twenty twenty rule.", text: "20-20-20|Every 20 minutes, look 20 feet away for 20 seconds" },
      { role: "compare", seconds: 2.8, say: "Tired eyes become rested eyes in a week.", text: "Tired eyes|Rested eyes", broll: "tired at screen|smiling outdoors" },
      { role: "steps", seconds: 3, say: "Water, a short walk, and seven hours of sleep.", text: "Drink water|Short walk|Sleep 7 hours" },
      { role: "example", seconds: 2.4, say: "I see this in my clinic every week.", broll: "doctor clinic" },
      { role: "point", seconds: 2.2, say: "Lower your screen brightness at night.", text: "Lower the brightness" },
      { role: "cta", seconds: 2.2, say: "" },
    ],
    name: "Dr. Ali Raza", handle: "@dr.aliraza", cta: "Follow for health tips",
  },
  {
    niche: "coach", kit: "energetic", tag: "CLIENT STORY", role_label: "Business coach",
    headline: "I lost my first 10 clients", headline_key: "10",
    beats: [
      { role: "hook", seconds: 2.6, say: "I lost my first ten clients in one month." },
      { role: "story", seconds: 2.4, say: "I was pricing too low and saying yes to everything.", broll: "laptop work" },
      { role: "question", seconds: 2.2, say: "So what changed?", text: "So what changed?" },
      { role: "example", seconds: 2.2, say: "I changed one thing.", broll: "handshake meeting" },
      { role: "stat", seconds: 2.2, say: "One offer, double the price.", text: "2x|my price, one clear offer" },
      { role: "proof", seconds: 2.4, say: "Now clients say this.", text: "Worth every rupee|Sana, client" },
      { role: "cta", seconds: 2.2, say: "" },
    ],
    name: "Coach Hamza", handle: "@coachhamza", cta: "Follow for more",
  },
  {
    niche: "real_estate", kit: "premium", tag: "JUST SOLD", role_label: "Property advisor",
    headline: "This home sold in 7 days", headline_key: "7",
    beats: [
      { role: "hook", seconds: 2.8, say: "This three bed home sold in seven days." },
      { role: "place", seconds: 2.6, say: "Five minutes from schools and parks.", text: "Green Valley|5 min to schools and parks" },
      { role: "story", seconds: 2.4, say: "Here is why it went so fast.", broll: "modern house" },
      { role: "compare", seconds: 2.8, say: "We staged the empty rooms first.", text: "Empty room|Staged room", broll: "empty room|living room" },
      { role: "stat", seconds: 2.2, say: "From listing to sold in one week.", text: "7 days|from listing to sold" },
      { role: "proof", seconds: 2.4, say: "The sellers were thrilled.", text: "Sold above our asking price|The sellers" },
      { role: "cta", seconds: 2.2, say: "" },
    ],
    name: "Ayesha Properties", handle: "@ayesha.homes", cta: "Book a viewing",
  },
];

function probeSeconds(file: string): number {
  const ffprobe = ffmpegBin().replace(/ffmpeg(\.exe)?$/i, (m) => m.replace("ffmpeg", "ffprobe"));
  const out = execFileSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString();
  return Number.parseFloat(out) || 0;
}

const videos = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((x) => /\.(mp4|mov|webm)$/i.test(x)).sort() : []);

function build(s: Sample) {
  // Beats back to back; each beat's words spread evenly inside it (previews have no voice).
  const words: TemplateWord[] = [];
  let at = 0;
  const beats = s.beats.map((b) => {
    const said = b.say.split(/\s+/).filter(Boolean);
    const span = (b.seconds - 0.3) / Math.max(1, said.length);
    said.forEach((text, i) => words.push({ text, start_s: +(at + 0.15 + i * span).toFixed(2), end_s: +(at + 0.15 + (i + 1) * span - 0.04).toFixed(2) }));
    const beat = { role: b.role, start_s: +at.toFixed(2), end_s: +(at + b.seconds).toFixed(2), text: b.text, broll: b.broll };
    at += b.seconds;
    return beat;
  });
  const caption_style = STYLE_KITS[s.kit].caption_style;
  const props: StyleTemplateProps = {
    kit: s.kit, duration_s: +at.toFixed(2), tag: s.tag, role_label: s.role_label, headline: s.headline, headline_key: s.headline_key,
    pages: simplePages(words, caption_style), caption_style, scenes: planScenes(beats, s.kit), broll: {}, face: null,
    name: s.name, handle: s.handle, cta: s.cta, preview: true,
  };

  const faceFile = [path.join(MEDIA, s.niche, "face.mp4"), ...videos(MEDIA).filter((x) => /^face/i.test(x)).map((x) => path.join(MEDIA, x))].find(existsSync);
  const clips = videos(path.join(MEDIA, s.niche)).filter((x) => !/^face/i.test(x));
  const labels = [...new Set(props.scenes.flatMap((x) => (x.broll ?? "").split("|").map((p) => p.trim())).filter(Boolean))];
  const broll: Record<string, { file: string; duration_s: number }> = {};
  labels.forEach((label, i) => {
    const clip = clips[i % Math.max(1, clips.length)];
    if (clip) broll[label] = { file: path.join(MEDIA, s.niche, clip), duration_s: probeSeconds(path.join(MEDIA, s.niche, clip)) };
  });
  return { props, media: { face: faceFile ? { file: faceFile, duration_s: probeSeconds(faceFile) } : null, broll } };
}

it("renders one preview reel per style kit and a contact sheet", async () => {
  mkdirSync(OUT, { recursive: true });
  console.log(`[templates] media folder: ${MEDIA} (${existsSync(MEDIA) ? "found" : "not found, stand-ins used"})`);
  const stills: string[][] = [];
  for (const s of SAMPLES) {
    const { props, media } = build(s);
    const workDir = path.join(OUT, `work-${s.niche}`);
    rmSync(workDir, { recursive: true, force: true });
    mkdirSync(workDir, { recursive: true });
    const out = path.join(OUT, `${s.niche}-${s.kit}.mp4`);
    const done = await renderScenesVideo({ props, media, fontsDir: path.join(ROOT, "assets", "fonts"), workDir, outFile: out, scale: 0.5 });
    rmSync(workDir, { recursive: true, force: true });
    console.log(`[templates] ${path.basename(out)} in ${done.seconds} s: ${props.scenes.map((x) => x.type).join(" → ")}`);
    // One still from the middle of every scene: a row per kit shows all its scenes.
    const row: string[] = [];
    for (const [i, scene] of props.scenes.entries()) {
      const still = path.join(OUT, `still-${s.niche}-${i}.png`);
      const t = scene.start_s + (scene.end_s - scene.start_s) * 0.7;
      execFileSync(ffmpegBin(), ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(t), "-i", out, "-frames:v", "1", still]);
      row.push(still);
    }
    stills.push(row);
  }

  // Contact sheet: one row per kit, one tile per scene.
  const all = stills.flat();
  const sheet = path.join(OUT, "contact-sheet.png");
  let k = 0;
  const layout = stills.flatMap((row, r) => row.map((_, c) => `${c * 224}_${r * 392}`));
  execFileSync(ffmpegBin(), [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    ...all.flatMap((x) => ["-i", x]),
    "-filter_complex",
    `${all.map((_, i) => `[${i}:v]scale=216:384,pad=224:392:4:4:white[s${i}]`).join(";")};${all.map(() => `[s${k++}]`).join("")}xstack=inputs=${all.length}:layout=${layout.join("|")}:fill=white[v]`,
    "-map", "[v]", sheet,
  ]);
  console.log(`[templates] contact sheet → ${sheet}`);
  expect(existsSync(sheet)).toBe(true);
}, 30 * 60_000);
