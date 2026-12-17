import type { SceneType, StyleKitName } from "@/lib/style-kits";

// Soft sound effects (owner, 3 Dec 2026): a "whoosh" when the picture changes, a "pop" when a
// card appears and a "click" when the pointer presses a follow / share button. We make the sounds ourselves with FFmpeg (nothing to download or license), as one
// quiet track the length of the video, mixed over voice and music (lib/music.ts). Pure.

export type SfxCue = { at_s: number; kind: SfxKind };

/**
 * pop / whoosh / click: every kit. The rest are Studio Pop's (17 Dec 2026, the brown-chair reel):
 * boom = a deep hit when a big word lands, tick = a soft key tap as a word or letter appears,
 * sparkle = bright little bells with the sparks, riser = a quick rising tone at the start,
 * swipe = a short whoosh as a card or picture flies in.
 */
export const SFX_KINDS = ["pop", "whoosh", "click", "boom", "tick", "sparkle", "riser", "swipe"] as const;
export type SfxKind = (typeof SFX_KINDS)[number];

/** Which kits have sounds: the calm one has none, the professional one only pops. */
const KIT_SOUNDS: Record<StyleKitName, SfxCue["kind"][]> = {
  energetic: ["pop", "whoosh", "click"],
  premium: ["pop", "whoosh", "click"],
  professional: ["pop", "click"],
  trust: [],
};

const PICTURE: readonly SceneType[] = ["split", "broll_circle", "before_after", "map_pin", "document_zoom", "end_card"];
const CARD: readonly SceneType[] = ["face_card", "side_card", "stat", "myth_fact", "checklist", "review_card", "question"];
/** Two sounds closer than this would blur into noise. */
const MIN_GAP_S = 1;

/** `clicks`: the times the pointer presses a button (always heard, however close together). */
export function sfxCues(scenes: { type: SceneType; start_s: number }[], kit: StyleKitName, clicks: number[] = []): SfxCue[] {
  const allowed = KIT_SOUNDS[kit];
  const cues: SfxCue[] = [];
  for (const [i, scene] of scenes.entries()) {
    if (i === 0) continue;
    const kind = PICTURE.includes(scene.type) ? "whoosh" : CARD.includes(scene.type) ? "pop" : null;
    if (!kind || !allowed.includes(kind)) continue;
    if (cues.length > 0 && scene.start_s - cues.at(-1)!.at_s < MIN_GAP_S) continue;
    cues.push({ at_s: scene.start_s, kind });
  }
  if (!allowed.includes("click")) return cues;
  return [...cues, ...clicks.map((at_s) => ({ at_s, kind: "click" as const }))].sort((a, b) => a.at_s - b.at_s);
}

const SOURCES: Record<SfxKind, string> = {
  // A mouse click: a sharp noise snap with a bright body, gone in 60 ms.
  click: "aevalsrc='(random(0)*2-1)*exp(-t*900)*0.55+sin(2*PI*2400*t)*exp(-t*320)*0.45':s=48000:d=0.06,volume=-1dB",
  // A key tap: like the click but smaller and duller.
  tick: "aevalsrc='(random(0)*2-1)*exp(-t*1500)*0.4+sin(2*PI*3400*t)*exp(-t*800)*0.18':s=48000:d=0.04,lowpass=f=7000,volume=-9dB",
  // A deep hit: a thump that falls in pitch (130 Hz down to 45 Hz) with a short noise crack on top.
  boom: "aevalsrc='sin(2*PI*(45*t+15*(1-exp(-6*t))))*exp(-t*3.2)*0.9+(random(0)*2-1)*exp(-t*45)*0.35':s=48000:d=0.9,lowpass=f=4000,volume=-7dB",
  // Little bells: three high notes one after another, ringing out.
  sparkle: "aevalsrc='sin(2*PI*5200*t)*exp(-t*10)*0.22+gt(t,0.05)*sin(2*PI*6900*t)*exp(-(t-0.05)*10)*0.18+gt(t,0.1)*sin(2*PI*6100*t)*exp(-(t-0.1)*10)*0.15':s=48000:d=0.5,volume=-6dB",
  // A rising tone (300 Hz to 2100 Hz in 0.45 s) with a breath of noise, cut off at the top.
  riser: "aevalsrc='(sin(2*PI*(300*t+2000*t*t))*0.25+(random(0)*2-1)*0.08)*(t/0.45)':s=48000:d=0.45,afade=t=out:st=0.42:d=0.03,volume=-6dB",
  // A short high whoosh.
  swipe: "anoisesrc=color=pink:sample_rate=48000:duration=0.25:seed=11,highpass=f=1200,lowpass=f=6000,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.13,volume=-7dB",
  // A short rounded blip.
  pop: "sine=frequency=520:sample_rate=48000:duration=0.14,afade=t=in:d=0.008,afade=t=out:st=0.02:d=0.12,volume=-3dB",
  // A breath of filtered noise that swells and goes.
  whoosh: "anoisesrc=color=pink:sample_rate=48000:duration=0.4:seed=7,highpass=f=500,lowpass=f=3500,afade=t=in:d=0.24,afade=t=out:st=0.24:d=0.16,volume=-4dB",
};

/**
 * The ffmpeg arguments that write the sound track to `output` (a .wav). Each kind of sound is made
 * once and copied (asplit) to each of its times, so a video with a hundred taps stays quick.
 */
export function buildSfxArgs(input: { cues: SfxCue[]; durationS: number; output: string }): string[] {
  const duration = Math.round(input.durationS * 1000) / 1000;
  const kinds = SFX_KINDS.filter((k) => input.cues.some((c) => c.kind === k));
  const graph: string[] = [];
  const labels: string[] = [];
  kinds.forEach((kind, k) => {
    const times = input.cues.filter((c) => c.kind === kind);
    const copies = times.map((_, j) => `[${kind}${j}]`);
    graph.push(`[${k + 1}:a]aformat=channel_layouts=stereo,asplit=${times.length}${copies.join("")}`);
    times.forEach((cue, j) => {
      graph.push(`[${kind}${j}]adelay=${Math.max(0, Math.round(cue.at_s * 1000))}:all=1[${kind}d${j}]`);
      labels.push(`[${kind}d${j}]`);
    });
  });
  graph.push(`[0:a]${labels.join("")}amix=inputs=${labels.length + 1}:duration=first:normalize=0[out]`);
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${duration}`,
    ...kinds.flatMap((kind) => ["-f", "lavfi", "-i", SOURCES[kind]]),
    "-filter_complex", graph.join(";"),
    "-map", "[out]", "-c:a", "pcm_s16le", input.output,
  ];
}
